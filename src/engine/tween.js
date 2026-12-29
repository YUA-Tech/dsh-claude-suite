// One scalar tween for every glyph morph in the suite.
//
// Retarget from the displayed value and follow the shared motion scale.
//
// Three further rules keep a replaced tween from writing after it lost:
//
//   * A job is only ever allowed to write while it is still the job the target
//     points at. A callback that starts another tween on the same target during
//     `apply` therefore retires this one without a frame ever being scheduled for
//     it, and a frame that was already queued becomes a no-op when it fires.
//   * The final frame retires the job *before* it applies the target value, and
//     only deletes it if it is still the registered one: a callback that starts a
//     new tween from the landing frame must not have its job deleted by the job
//     that just finished.
//   * `dispose` is sticky, and a `to()` after it writes nothing at all — not even
//     the end value. A disposed tween has no owner left to animate.
//   * The final frame applies the target value itself rather than the eased value
//     at k = 1, so a glyph lands exactly on its shape instead of a hair short of it.
//
// The curve a tween follows depends on whether it is replacing a moving one:
//
//   * From rest it is the suite's out-curve: the glyph leaves decisively and
//     settles with the surface it sits in.
//   * Replacing a moving tween it is a cubic Hermite whose starting slope is
//     exactly the velocity the old tween had and whose ending slope is zero, so
//     the value turns around instead of changing speed at the seam. The starting
//     slope is clamped to the distance still to travel, which bounds the overshoot
//     at about 5% of that distance — enough to read as momentum, not as a bounce.

export const MORPH_MS = 190;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function createMorphTween({ env, cse, motionScale, duration = MORPH_MS } = {}) {
  const jobs = new Map(); // target -> { t, v, stop, lastAt }
  const raf =
    typeof env?.requestAnimationFrame === "function" ? env.requestAnimationFrame.bind(env) : null;
  const caf =
    typeof env?.cancelAnimationFrame === "function" ? env.cancelAnimationFrame.bind(env) : null;
  let disposed = false;

  const now = () => {
    const v = env?.performance?.now?.();
    return Number.isFinite(v) ? v : Date.now();
  };

  // The suite's motion scale is a CSS token, so it is read the way the stylesheet
  // reads it. `--motion: 0.5` makes every transition twice as slow, and the glyph
  // follows rather than keeping a private 190 ms.
  const scaleOf =
    typeof motionScale === "function"
      ? motionScale
      : () => {
          try {
            const computedStyle = env?.getComputedStyle?.(env.document?.documentElement);
            const raw = computedStyle?.getPropertyValue?.("--motion")?.trim();
            const v = raw ? Number(raw) : 1;
            return Number.isFinite(v) ? Math.max(0, Math.min(2, v)) : 1;
          } catch {
            return 1;
          }
        };

  function stop(job) {
    if (!job?.stop) return;
    try {
      job.stop();
    } catch {}
    job.stop = null;
  }

  function cancel(target) {
    const job = jobs.get(target);
    if (!job) return;
    stop(job);
    jobs.delete(target);
  }

  // The value currently on screen, or null when nothing is in flight.
  function current(target) {
    return jobs.get(target)?.t ?? null;
  }

  function arm(fn) {
    // The shared scheduler owns the frame whenever it can take one, so a glyph
    // morph can never add a second frame loop next to the rest of the suite. A
    // scheduler that declines returns 0 and the tween falls back to its own frame.
    if (cse && typeof cse.schedule === "function") {
      try {
        const id = cse.schedule(fn, "mixed");
        if (id) return () => cse.cancel?.(id);
      } catch {}
    }
    if (cse?.paused?.() || !raf) return null;
    const id = raf(fn);
    return () => caf?.(id);
  }

  function to(target, apply, from, end, { reduced = false, animate = true } = {}) {
    // A disposed tween has no owner left: it must not write, not even the end
    // value, because nothing will ever animate that element again.
    if (disposed) return;
    // Whatever is already on screen wins over the caller's starting value, so a
    // reverse can never jump back to the endpoint it was travelling from. The
    // caller's value is only the fallback for the first appearance.
    const live = current(target);
    const start = live === null ? from : live;
    const running = jobs.get(target);
    // The speed the glyph already has is carried into the new tween, so a reverse
    // turns around instead of stopping dead and starting again. A job that has
    // not moved yet is not "moving", and keeps the out-curve.
    const inherited = running?.v ?? 0;
    const moving = Boolean(running) && inherited !== 0;
    cancel(target);
    const ms = reduced || !animate ? 0 : duration * scaleOf();
    if (!(ms > 16) || !raf || cse?.paused?.()) {
      apply(end);
      return;
    }
    const started = now();
    const job = { t: start, v: inherited, stop: null };
    jobs.set(target, job);
    apply(start);
    // A callback that started another tween on this target owns it now.
    if (jobs.get(target) !== job) return;
    // The starting slope of a retarget is the velocity the old tween had, in the
    // units this curve uses, clamped to the distance still to travel so the
    // overshoot stays a fraction of it.
    const span = Math.abs(end - start);
    const slope = moving ? Math.max(-span, Math.min(span, inherited * ms)) : 0;
    const step = () => {
      if (disposed || jobs.get(target) !== job) return;
      if (target?.isConnected === false) return cancel(target);
      const k = clamp01((now() - started) / ms);
      if (k >= 1) {
        // Exact landing: the eased value at k = 1 is `end` only in exact
        // arithmetic, and a glyph that stops a hair short of its shape is visible.
        // The job is retired first and only deleted if it is still the registered
        // one, so a callback that starts a new tween from this frame keeps its job.
        job.t = end;
        job.v = 0;
        job.stop = null;
        apply(end);
        if (jobs.get(target) === job) jobs.delete(target);
        return;
      }
      const k2 = k * k;
      const k3 = k2 * k;
      const next = moving
        ? (2 * k3 - 3 * k2 + 1) * start + (k3 - 2 * k2 + k) * slope + (3 * k2 - 2 * k3) * end
        : start + (end - start) * (1 - (1 - k) ** 3);
      // The speed handed to the next tween is the exact derivative of this curve
      // rather than the difference between two frames: a dropped frame must not
      // change the speed a reverse inherits.
      const derivative = moving
        ? (6 * k2 - 6 * k) * (start - end) + (3 * k2 - 4 * k + 1) * slope
        : (end - start) * 3 * (1 - k) * (1 - k);
      job.v = derivative / ms;
      job.t = next;
      apply(next);
      if (jobs.get(target) === job) job.stop = arm(step);
    };
    job.stop = arm(step);
  }

  function dispose() {
    disposed = true;
    for (const target of [...jobs.keys()]) cancel(target);
  }

  return { to, cancel, current, dispose };
}
