import { advance, intervalFor } from "./streamTiming.js";

// One clock per mounted live suffix. A long interval sleeps until near the
// deadline instead of scheduling discarded React work on every display tick.
export function createStreamClock({ clock, env, cse, studio, stream, segmenter, blocked, stats }) {
  const now = () => env.performance.now();
  const pressure = () => stream.frameLoad?.() ?? cse?.load?.() ?? 0;
  const lag = (state) => (state.row ? stream.followLag?.(state.row) || 0 : 0);

  function cancel(state) {
    if (state.timer) env.clearTimeout(state.timer);
    if (state.frame) clock.cancelAnimationFrame(state.frame);
    state.frame = state.timer = 0;
    state.wake = state.onFrame = null;
  }
  function start(state) {
    if (state.frame || state.timer || state.stopped || state.length >= state.text.length) return;
    function wake() {
      if (state.stopped || state.wake !== wake) return;
      state.timer = 0;
      state.wake = null;
      state.onFrame = tick;
      state.frame = clock.requestAnimationFrame(tick);
      if (!state.frame && !state.stopped) drain();
    }
    function drain() {
      state.length = state.text.length;
      state.redraw();
    }
    function tick(time) {
      if (state.stopped || state.onFrame !== tick) return;
      state.onFrame = null;
      state.frame = 0;
      stats.ticks++;
      if (blocked()) return drain();
      try {
        if (advance(state, time, studio?.speed?.() || 1, lag(state), pressure(), segmenter)) {
          stats.releases++;
          state.redraw();
        }
        start(state);
      } catch {
        stats.errors++;
        cancel(state);
        drain();
      }
    }
    const wait = intervalFor(state, lag(state), pressure()) - (now() - state.last);
    state.wake = wake;
    if (wait > 18 && env.setTimeout && env.clearTimeout) {
      stats.sleeps++;
      state.timer = env.setTimeout(wake, wait - 8);
    } else wake();
  }
  // Reuse host updates after a frame, even for a short token. The
  // highlight timeline already handles the per-glyph reveal.
  function accept(state, text) {
    if (text === state.text) return false;
    const wait = Math.max(16, intervalFor(state, lag(state), pressure()));
    return now() - state.last >= wait;
  }
  return { start, cancel, accept };
}
