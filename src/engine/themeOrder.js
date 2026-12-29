// DSH's renderer installs module styles synchronously from subscribeModules.
// Wait for the same publication to finish, then move only our own sheets,
// preserving their order. A DOM move can recreate a style's CSSStyleSheet.
const HOST = 'style[data-plugin^="@deepseek-ai/dsh-"][data-path]';
const OWN = "style[data-cs-deferred],style[data-cs-theme]";
export function bindThemeOrder(host, env, style, bindGroups, invalidate, telemetry) {
  const head = env.document.head;
  const stats = { source: "static", checks: 0, repairs: 0, errors: 0 };
  let disposed = false,
    queued = false,
    off,
    observer,
    unbind,
    sheet,
    report;
  function groups() {
    if (unbind && sheet === style.sheet) return;
    unbind?.();
    sheet = style.sheet;
    unbind = bindGroups();
  }
  function sync() {
    queued = false;
    if (disposed || !head?.querySelectorAll || style.parentNode !== head) return;
    stats.checks++;
    try {
      const hosts = head.querySelectorAll(HOST);
      const last = hosts[hosts.length - 1];
      if (last) {
        const before = last.nextSibling;
        let changed = false;
        for (const node of head.querySelectorAll(OWN)) {
          if (!(node.compareDocumentPosition(last) & 4)) continue;
          head.insertBefore(node, before);
          changed = true;
        }
        if (changed) {
          stats.repairs++;
          groups();
          invalidate();
        }
      }
    } catch {
      stats.errors++;
    }
  }
  function request() {
    if (disposed || queued) return;
    queued = true;
    Promise.resolve().then(sync);
  }
  groups();
  try {
    const modules = host.get?.("modules") ?? host.modules;
    if (typeof modules?.subscribeModules === "function") {
      off = modules.subscribeModules(request);
      stats.source = "modules";
    }
  } catch {
    stats.errors++;
  }
  // The renderer can first mount AFTER the last module publication.
  // Observe only direct head additions to cover that initial mount and
  // late style replacement. Never observe body, text, or computed styles.
  if (env.MutationObserver && head?.querySelectorAll) {
    try {
      observer = new env.MutationObserver((records) => {
        for (const record of records)
          for (const node of record.addedNodes) if (node.matches?.(HOST)) return request();
      });
      observer.observe(head, { childList: true });
      if (!off) stats.source = "head";
    } catch {
      stats.errors++;
    }
  }
  report = telemetry?.("themeOrder", () => ({ ...stats }));
  request();
  return () => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    try {
      off?.();
    } finally {
      report?.();
      unbind?.();
    }
  };
}
