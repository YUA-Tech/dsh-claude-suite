// Ctrl+F expansion safety for content the host keeps under hidden="until-found".
// Selectively adapted from rezon-aki/dsh-streamfold (MIT License, see NOTICE.md).

export function bindBeforeMatchExpand({ doc, scope, onReveal = null } = {}) {
  if (!doc || !scope) return () => {};
  scope.listen(
    doc,
    "beforematch",
    (ev) => {
      const target = ev.target;
      if (!target || target.nodeType !== 1) return;
      const hiddenAncestor = target.closest?.('[hidden="until-found"]');
      if (hiddenAncestor) {
        hiddenAncestor.removeAttribute("hidden");
      }
      onReveal?.(target);
    },
    true,
  );
  return () => {};
}

// The host owns hidden="until-found" and its scrollport. Keep only the
// closing subtree paintable until the effect ends. No height/line reads.
export function bindProcessMotion(doc, scope, studio, cse) {
  const blocked = () => studio.blocked("feedback") || doc.hidden || cse?.paused?.() || cse?.load?.() >= 2;
  const active = new Map();
  const pending = new Set();
  function release(el) {
    const state = active.get(el);
    if (!state) return;
    active.delete(el);
    state.job.cancel();
    el.removeAttribute("data-cs-folding");
    for (const child of state.held) child.removeAttribute("data-cs-fold-hold");
  }
  function animate(el, held) {
    const previous = active.get(el);
    const closing = !!el.hidden;
    const end = closing ? 0 : 1;
    let start = 1 - end;
    if (previous) {
      // Sample the eased visual scale, even on a reversal before first paint.
      const progress = previous.job.effect?.getComputedTiming?.().progress ?? 0;
      start = previous.from + (previous.to - previous.from) * progress;
      release(el);
    }
    if (!el.animate || Math.abs(end - start) < .01) return;
    const duration = (closing ? 245 : 285) * Math.max(.32, Math.abs(end - start)) *
      (cse?.load?.() ? .72 : 1) / (studio.speed?.() || 1);
    const keep = closing ? [el, ...held] : [];
    const frame = value => ({ transform: "scaleY(" + value + ")" });
    const timing = {id:"claude-process-fold", duration, easing:"cubic-bezier(.26,.52,.27,1)"};
    const frames = [frame(start), frame(end)];
    try {
      const job = cse?.motion?.animate
        ? cse.motion.animate(el, frames, timing, "process-fold")
        : el.animate(frames, timing);
      const finish = () => { if (active.get(el)?.job === job) release(el); };
      active.set(el, {job, held:keep, from:start, to:end});
      el.setAttribute("data-cs-folding", "");
      for (const child of keep) child.setAttribute("data-cs-fold-hold", "");
      job.finished.then(finish, finish);
    } catch { release(el); }
  }
  function clear() {
    for (const stop of pending) stop();
    for (const element of active.keys()) release(element);
  }
  scope.own(clear);
  scope.listen(doc, "beforematch", clear, true);
  scope.listen(doc, "visibilitychange", () => { if (doc.hidden) clear() });
  if (studio.subscribe) scope.own(studio.subscribe(() => { if (blocked()) clear() }));
  scope.listen(doc, "click", event => {
    const button = event.target.closest?.("button[data-process-activity],button[data-turn-process]");
    if (!button || blocked()) return;
    const row = button.closest("[data-chat-turn]");
    if (!row?.parentElement) return;
    const nodes = button.hasAttribute("data-process-activity")
      ? [doc.getElementById(button.getAttribute("aria-controls"))].filter(el =>
          el?.matches("[data-step-process-body]") && row.contains(el))
      : [...row.parentElement.children].filter(el =>
          el.dataset.chatTurn === row.dataset.chatTurn && el !== row &&
          el.matches("[data-step-process],[data-turn-process-member]"));
    if (!nodes.length) return;
    const before = nodes.map(el => {
      const body = !el.hidden && el.matches("[data-step-process]") &&
        el.querySelector("[data-step-process-body]:not([hidden])");
      const held = body ? [body, ...body.querySelectorAll(
        "[data-step-process-content] > [data-turn-process-member]:not([hidden])"
      )] : [];
      return [el, !!el.hidden, held];
    });
    const observer = new MutationObserver(() => {
      stop();
      if (blocked()) return;
      for (const [el, hidden, held] of before) {
        if (!el.isConnected || el.hasAttribute("data-chat-motion")) release(el);
        else if (hidden !== !!el.hidden) animate(el, held);
      }
    });
    function stop() {
      observer.disconnect();
      clearTimeout(timer);
      pending.delete(stop);
    }
    const timer = setTimeout(stop, 350);
    pending.add(stop);
    for (const element of nodes) observer.observe(element, { attributeFilter: ["hidden"] });
  }, true);
}
