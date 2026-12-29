// A grid track transition lays out every mounted turn on every frame. Disable
// grid-template-columns transitions while managed, settle the grid once, and
// slide the two GPU-composited columns together instead.
function resolveRailColumns(nav) {
  // The right column and shell footer are host data anchors. Only accept
  // the known sibling relationship, never arbitrary adjacent user content.
  for (let col = nav?.parentElement; col; col = col.parentElement) {
    const frame = col.parentElement;
    const center = col.nextElementSibling;
    if (center?.nextElementSibling?.hasAttribute?.('data-rightbar-col') &&
        frame?.querySelector?.(':scope > [data-shell-bottom]')) return {col,frame,center};
  }
  const col = nav?.closest?.('[class*="_sidebarCol"]');
  const frame = col?.parentElement;
  return {col,frame,center:frame?.querySelector?.(':scope > [class*="_centerCol"]')};
}

export function bindRailMotion(nav, env, scale, cse) {
  const {col,frame,center} = resolveRailColumns(nav);
  if (!center?.animate || !env.MutationObserver) return;
  col.setAttribute?.('data-cs-rail-column','sidebar');
  center.setAttribute?.('data-cs-rail-column','center');
  frame.setAttribute('data-cs-rail-managed', '1');
  const width = () => {
    const rect = col.getBoundingClientRect?.();
    if (rect && Number.isFinite(rect.width) && rect.width > 0) return rect.width;
    if (
      frame.hasAttribute('data-sidebar-collapsed') &&
      frame.hasAttribute('data-rightbar-collapsed') &&
      !frame.hasAttribute('data-sidebar-drawer') &&
      env.document?.documentElement?.getAttribute?.('data-platform') !== 'darwin'
    ) {
      return 56;
    }
    const inlineW = parseFloat(frame.style?.gridTemplateColumns);
    return Number.isFinite(inlineW) ? inlineW : 0;
  };
  const right = frame.querySelector(':scope > [data-rightbar-col]');
  const rightWidth = () => frame.hasAttribute('data-rightbar-collapsed')
    ? 0 : right?.getBoundingClientRect?.().width || 0;
  const duration = () => {
    const rate = scale();
    const ms = rate > 0 && Number.isFinite(rate) ? Math.round(340 * rate) : 0;
    const value = ms + 'ms';
    if (frame.style?.getPropertyValue?.('--cs-rail-time') !== value)
      frame.style?.setProperty?.('--cs-rail-time', value);
    return ms;
  };
  duration();
  let last = width(), lastRight = rightWidth(), run = null;
  let leftOffset = 0, centerOffset = 0, wakePending = false;
  const gestureBlocked = () =>
    frame.hasAttribute('data-dragging') ||
    !!frame.matches?.('[data-sidebar-drawer],[data-sidebar-instant]');
  function notifyEnd() {
    if (typeof env.dispatchEvent !== 'function') return;
    try {
      const Ev = env.Event || globalThis.Event;
      if (Ev) env.dispatchEvent(new Ev('cs-rail-slide-end'));
    } catch {}
  }
  function clear(notify = false) {
    const had = !!run || frame.hasAttribute('data-cs-rail-slide');
    if (run) {
      for (const a of run) {
        try { a.cancel(); } catch {}
      }
    }
    run = null;
    leftOffset = centerOffset = 0;
    frame.removeAttribute('data-cs-rail-slide');
    if (notify && had) notifyEnd();
  }
  function update(records) {
    const next = width(), before = last;
    const nextRight = rightWidth(), beforeRight = lastRight;
    last = next;
    lastRight = nextRight;
    if (wakePending && !gestureBlocked()) {
      wakePending = false;
      notifyEnd();
    }
    const rightToggle = records.some(r => r.attributeName === 'data-rightbar-collapsed');
    const toggle = rightToggle || records.some(r => r.attributeName === 'data-sidebar-collapsed');
    if (!toggle && next === before && nextRight === beforeRight && !gestureBlocked()) return;
    const progress = run?.[0]?.effect?.getComputedTiming?.()?.progress ?? 0;
    const rest = run ? 1 - progress : 0;
    // Compare the two viewport midpoints, not just the leading edge.
    const dx = before - next + rest * leftOffset;
    const mid = (before - next + nextRight - beforeRight) / 2 + rest * centerOffset;
    const interrupted = !!run || frame.hasAttribute('data-cs-rail-slide');
    clear(false);
    const ms = toggle ? duration() : 0;
    if (
      !toggle ||
      !Number.isFinite(dx) ||
      !Number.isFinite(mid) ||
      Math.max(Math.abs(dx), Math.abs(mid)) < 1 ||
      (rightToggle && frame.hasAttribute('data-rightbar-instant')) ||
      frame.matches?.('[data-sidebar-drawer],[data-dragging],[data-sidebar-instant]') ||
      !frame.hasAttribute('data-animating')
    ) {
      // A cancelled slide no longer has an animation whose finish would report
      // the end. Consumers that deferred work while sliding (history layout,
      // soft edges) must still be woken instead of staying parked forever.
      if (interrupted) {
        notifyEnd();
        // A drag or drawer blocks the wake-up consumers. Remember to wake them
        // when that blocker goes away (the observed attribute change calls us).
        wakePending = gestureBlocked();
      }
      return;
    }
    if (!ms) {
      if (interrupted) {
        notifyEnd();
        wakePending = gestureBlocked();
      }
      return;
    }
    const phase = rightToggle ? (nextRight ? 'right-open' : 'right-close') : (dx < 0 ? 'open' : 'close');
    frame.setAttribute('data-cs-rail-slide', phase);
    const timing = {
      duration: ms,
      easing: 'cubic-bezier(.25,.75,.25,1)',
      fill: 'backwards',
    };
    leftOffset = dx;
    centerOffset = mid;
    const current = (run = []);
    try {
      // Let viewport-fixed overlays measure the settled grid before transforms.
      if (env.CustomEvent) env.dispatchEvent?.(new env.CustomEvent('cs-rail-slide-start', {
        detail: { timing, frame },
      }));
      for (const [el, distance] of [[col, dx], [center, mid]]) {
        if (Math.abs(distance) < 0.5) continue;
        current.push(el.animate([
          { transform: 'translate3d(' + distance + 'px, 0, 0)' },
          { transform: 'translate3d(0px, 0, 0)' },
        ], { ...timing, id: 'cs-rail-slide' }));
      }
      const done = () => {
        if (run === current) clear(true);
      };
      current[0].finished.then(done, done);
    } catch {
      clear(true);
    }
  }
  const onResize = () => {
    clear(true);
    last = width();
    lastRight = rightWidth();
  };
  const observer = new env.MutationObserver(update);
  observer.observe(frame, {
    attributeFilter: [
      'style',
      'data-sidebar-collapsed',
      'data-rightbar-collapsed',
      'data-sidebar-drawer',
      'data-sidebar-instant',
      'data-dragging',
    ],
  });
  const offActivity = cse?.onActivity?.(paused => paused ? clear(true) : onResize());
  env.addEventListener?.('resize', onResize);
  return () => {
    offActivity?.();
    observer.disconnect();
    env.removeEventListener?.('resize', onResize);
    clear(true);
    frame.style?.removeProperty?.('--cs-rail-time');
    col.removeAttribute?.('data-cs-rail-column');
    center.removeAttribute?.('data-cs-rail-column');
    frame.removeAttribute('data-cs-rail-managed');
  };
}
