import { revealEnd } from "./streamGraphemes.js";

export function scanFence(state, text) {
  // Commit complete lines only. The current line can still become a closing fence.
  function next(line) {
    const m = /^ {0,3}(\x60{3,}|~{3,})([\s\S]*)$/.exec(line);
    const open = state.open;
    if (!m) return open;
    if (open) return m[1].startsWith(open) && !m[2].trim() ? "" : open;
    return m[1][0] === "\x60" && m[2].includes("\x60") ? "" : m[1];
  }
  // State belongs to one append-only prefix. A non-marker line cannot
  // become a fence once its first non-space character is known.
  function lineAt(end) {
    const prefix = text.slice(state.offset, Math.min(end, state.offset + 4));
    return /^ {0,3}[~\x60]/.test(prefix) ? next(text.slice(state.offset, end)) : state.open;
  }
  // CommonMark line endings: LF, CRLF or a lone CR. A CRLF split across
  // chunks only adds an empty line, which cannot open or close a fence.
  const from = state.scanned ?? state.offset;
  let lf = text.indexOf("\n", from),
    cr = text.indexOf("\r", from);
  while (lf >= 0 || cr >= 0) {
    const end = cr < 0 || (lf >= 0 && lf < cr) ? lf : cr;
    state.open = lineAt(end);
    state.offset = end + 1;
    if (end === lf) lf = text.indexOf("\n", state.offset);
    else cr = text.indexOf("\r", state.offset);
  }
  state.scanned = text.length;
  return !!lineAt(text.length);
}

export function intervalFor(state, lag, pressure) {
  if (state.outside) return 100;
  const cost = state.code ? 34 + 22 * lag : state.reasoning ? 25 + 15 * lag : 0;
  const length = state.text.length;
  const markdown = length > 32768 ? 50 : length > 8192 ? 34 : 0;
  return Math.max(cost, markdown, pressure >= 2 ? 40 : pressure ? 24 : 0);
}

export function advance(state, now, speed, lag, pressure, segmenter) {
  const { text, outside } = state;
  const gap = text.length - state.length;
  if (!gap) return false;
  const interval = intervalFor(state, lag, pressure);
  const elapsed = now - state.last;
  if (elapsed + 0.5 < interval) return false;
  // Bound delay even when the viewport is catching up. Do not replay a long
  // background backlog. Let the Markdown parser see a single code snapshot.
  if (outside || state.code || pressure >= 2 || text.length > 8192 || gap > 2048)
    state.length = text.length;
  else {
    const dt = Math.min(48, Math.max(0, now - state.tick));
    state.tick = now;
    const target = 1 - 0.45 * Math.min(1, Math.max(0, lag));
    state.scale += (target - state.scale) * Math.min(1, dt / (target < state.scale ? 50 : 200));
    // Feed longer slices to expensive Markdown renders under pressure.
    // A checkpoint covers only the backlog that existed when it was taken.
    // New arrivals cannot postpone old characters indefinitely.
    const windowMs = pressure ? 82 : 105;
    state.credit += dt * (0.085 * speed * state.scale + gap / windowMs);
    let count = Math.floor(state.credit);
    if (state.checkpoint && now >= state.deadline) count = Math.max(count, state.checkpoint - state.length);
    if (!count) return false;
    state.credit = Math.max(0, state.credit - count);
    state.length = revealEnd(text, Math.min(text.length, state.length + count), segmenter);
  }
  if (state.checkpoint && state.length >= state.checkpoint) {
    state.checkpoint = state.length < text.length ? text.length : 0;
    state.deadline = now + 135;
  }
  state.last = now;
  if (state.length === text.length) state.credit = 0;
  return true;
}
