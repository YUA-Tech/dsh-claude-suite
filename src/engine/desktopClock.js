// Window focus and document visibility are independent on desktop. Keep at
// most one native wake-up. A suspended queue owns no timer or browser frame.
export function createDesktopClock(env, onChange) {
  const doc = env.document;
  const now = () => env.performance.now();
  const hidden = () => !!doc?.hidden || doc?.visibilityState === "hidden";
  const listeners = [];
  let blurred, away, paused = true, stopped = true;
  let inputAt = 0, lastFrame = -Infinity, frame = null, timer = null, pending;
  const idle = () => now() - inputAt >= 20000;
  function disarm() {
    if (timer != null) env.clearTimeout(timer);
    if (frame != null) env.cancelAnimationFrame(frame);
    frame = timer = null;
  }
  function arm() {
    if (paused || !pending || frame != null || timer != null) return;
    const delay = idle() ? lastFrame + 1000 / 30 - now() : 0;
    if (delay > 0 && env.setTimeout && env.clearTimeout) {
      const id = timer = env.setTimeout(() => {
        if (timer !== id) return;
        timer = null;
        arm();
      }, Math.ceil(delay));
      return;
    }
    const id = frame = env.requestAnimationFrame(time => {
      if (frame !== id || paused) return;
      const run = pending;
      pending = frame = null;
      lastFrame = now();
      run(time);
    });
  }
  function input() {
    if (paused) return;
    inputAt = now();
    if (timer != null) { disarm(); arm(); }
  }
  function update() {
    const next = hidden() || blurred || away;
    if (stopped || next === paused) return;
    paused = next;
    lastFrame = -Infinity;
    if (paused) disarm();
    else inputAt = now();
    onChange(paused);
    arm();
  }
  function listen(target, type, fn, capture = false) {
    if (!target?.addEventListener) return;
    target.addEventListener(type, fn, {passive:true, capture});
    listeners.push(() => target.removeEventListener(type, fn, capture));
  }
  function start() {
    stopped = away = false;
    blurred = doc?.hasFocus?.() === false;
    paused = blurred || hidden();
    inputAt = now();
    lastFrame = -Infinity;
    listen(env, "blur", () => { blurred = true; update(); });
    listen(env, "focus", () => { blurred = false; update(); });
    listen(env, "pagehide", () => { away = true; update(); });
    listen(env, "pageshow", () => { away = false; blurred = doc?.hasFocus?.() === false; update(); });
    listen(doc, "visibilitychange", update);
    for (const event of ["pointerdown","pointermove","wheel","keydown","input","touchstart","dragover"])
      listen(doc, event, input, true);
  }
  function cancel() { pending = null; disarm(); }
  return {
    start, cancel, idle,
    stop() {
      paused = stopped = true;
      cancel();
      for (const remove of listeners.splice(0)) remove();
    },
    paused: () => paused,
    request(callback) { pending = callback; arm(); },
    snapshot: () => ({paused, idle:idle(), armed:Number(frame != null || timer != null)}),
  };
}
