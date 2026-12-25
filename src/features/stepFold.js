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
        hiddenAncestor.setAttribute("data-cs-search-revealed", "1");
      }
      onReveal?.(target);
    },
    true,
  );
  return () => {};
}

// DSH keeps both levels searchable via hidden=until-found. Measure only the
// clicked turn, without changing its open state or replacing any host nodes.
export function bindProcessMotion(doc, scope, studio, cse) {
  const clock = cse?.frames?.process ?? globalThis;
  const blocked = () => studio.blocked("feedback") || doc.hidden || cse?.load?.() >= 2;
  const active = new Map();
  const pending = new Set();
  function measure(el) {
    // Measuring a hidden until-found subtree forces Chromium to lay out its descendants.
    const css = el.hidden && !active.has(el) ? null : getComputedStyle(el);
    return {
      height: (css ? el.offsetHeight : 0) + "px",
      opacity: css ? Number(css.opacity) : 0,
      marginTop: css?.marginTop || "0px",
      contentVisibility: "visible",
      overflow: css?.overflow || "clip",
    };
  }
  function release(el) {
    const state = active.get(el);
    if (!state) return;
    active.delete(el);
    if (state.raf) clock.cancelAnimationFrame(state.raf);
    state.job.cancel();
    for (const child of state.held) child.removeAttribute("data-cs-fold-hold");
  }
  function animate(el, start, end, held) {
    if (start.height === end.height || !el.animate) return;
    // The host scroll-follow controller moves a scrollable process body to the
    // floor while it opens. `overflow: clip` forbids scrollTop writes and made
    // the expanded process stay at the top. Keep the body\'s own scroll overflow
    // for the opening direction; clipping is for closing only.
    if (!el.hidden && el.matches?.("[data-step-process-body]") && end.overflow !== "visible") {
      start = { ...start, overflow: end.overflow };
    } else {
      start = { ...start, overflow: "clip" };
      end = { ...end, overflow: "clip" };
    }
    const duration = (el.hidden ? 245 : 285) * (cse?.load?.() ? .72 : 1) / (studio.speed?.() || 1);
    const job = el.animate([start, end], {
      duration, easing: "cubic-bezier(.26,.52,.27,1)",
    });
    // Limit the distance travelled after a slow host layout. Keep the
    // current presentation frame when a second click reverses direction.
    job.pause();
    // DSH closes the nested body and all its rows in the same commit.
    // Preserve only previously visible members until the outer clip is shut.
    if (el.hidden) {
      for (const child of held) child.setAttribute("data-cs-fold-hold", "");
    }
    const state = { job, held, raf: 0 };
    active.set(el, state);
    let last;
    function tick(now) {
      state.raf = 0;
      if (active.get(el)?.job !== job) return;
      const time = job.currentTime + (last ? Math.min(24, now - last) : 8);
      last = now;
      if (time >= duration || !el.isConnected || blocked()) {
        release(el);
        return;
      }
      job.currentTime = time;
      if (!(state.raf = clock.requestAnimationFrame(tick))) release(el);
    }
    if (!(state.raf = clock.requestAnimationFrame(tick))) release(el);
  }
  function clear() {
    for (const stop of pending) stop();
    for (const element of active.keys()) release(element);
  }
  scope.own(clear);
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
      return [el, measure(el), !!el.hidden, held];
    });
    const observer = new MutationObserver(() => {
      stop();
      if (blocked()) return;
      const changed = before.filter(([el,,hidden]) =>
        el.isConnected && hidden !== !!el.hidden && !el.hasAttribute("data-chat-motion"));
      for (const [el] of changed) {
        release(el);
      }
      const targets = changed.map(([el]) => measure(el));
      changed.forEach(([el, from,, held], index) => animate(el, from, targets[index], held));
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
