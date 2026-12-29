// Limit the distance consumed by the spring, not the dimensions of host rows.
// Units are CSS pixels and milliseconds. Reserve stopping distance as we land.
export function travelBudget(distance, viewport, elapsed, previousRate) {
  const acceleration = 0.012;
  const cruise = Math.max(1, Math.min(3, viewport / 400));
  const braking = Math.sqrt(2 * acceleration * Math.max(0, distance));
  return elapsed * Math.min(cruise, braking, previousRate + acceleration * elapsed);
}

// Capture intent before the browser applies its first scroll delta. In
// particular, ResizeObserver may wake a parked spring in that same frame.
export function listenForReading(resources, env, current, interrupt) {
  const doc = env.document;
  const keys = new Set(["ArrowUp", "PageUp", "Home"]);
  function handle(target, wheel) {
    const active = wheel ? null : current();
    const pane =
      target?.closest?.("[data-conversation-scroll]") ||
      (!wheel &&
        (target === doc || target === doc.body || active?.scope.contains(target)) &&
        active?.scroller);
    if (!pane) return;
    for (
      let el = target?.nodeType === 1 && pane.contains(target) ? target : null;
      el && el !== pane;
      el = el.parentElement
    ) {
      if (
        el.scrollTop > 0 &&
        el.scrollHeight > el.clientHeight + 2 &&
        /^(auto|scroll)$/.test(env.getComputedStyle?.(el)?.overflowY)
      )
        return;
    }
    interrupt(pane);
  }
  resources.listen(
    doc,
    "wheel",
    (e) => {
      if (e.deltaY < 0 && !e.ctrlKey && !e.defaultPrevented) handle(e.target, true);
    },
    { capture: true, passive: true },
  );
  resources.listen(
    doc,
    "keydown",
    (e) => {
      if (
        !e.isComposing &&
        !e.defaultPrevented &&
        !e.altKey &&
        (keys.has(e.key) ||
          (e.shiftKey && e.key === " " && !e.target?.closest?.('button,[role="button"]'))) &&
        !e.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
      )
        handle(e.target, false);
    },
    true,
  );
}
