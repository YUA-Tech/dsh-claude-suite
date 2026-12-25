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
    const prefix = text.slice(state.offset, Math.min(end,state.offset+4));
    return /^ {0,3}[~\x60]/.test(prefix) ? next(text.slice(state.offset,end)) : state.open;
  }
  // CommonMark line endings: LF, CRLF or a lone CR. A CRLF split across
  // chunks only adds an empty line, which cannot open or close a fence.
  const from = state.scanned ?? state.offset;
  let lf = text.indexOf("\n", from), cr = text.indexOf("\r", from);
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

export function advance(state, now, speed, lag, pressure, segmenter) {
  const {text, reasoning, outside} = state;
  const gap = text.length - state.length;
  if (!gap) return false;
  const interval = outside ? 100 : Math.max(state.code ? 34 + 22 * lag : reasoning ? 25 + 15 * lag : 0, pressure >= 2 ? 40 : pressure ? 24 : 0);
  const elapsed = now - state.last;
  if (elapsed + .5 < interval) return false;
  // Bound delay even when the viewport is catching up. Do not replay a long
  // background backlog. Let the Markdown parser see a single code snapshot.
  if (outside || state.code || gap > 2048) state.length = text.length;
  else {
    const dt = Math.min(48, Math.max(0, now - state.tick));
    state.tick = now;
    const target = 1 - .45 * Math.min(1, Math.max(0, lag));
    state.scale += (target - state.scale) * Math.min(1, dt / (target < state.scale ? 50 : 200));
    state.credit += dt * (.085 * speed * state.scale + gap / 105);
    const count = Math.floor(state.credit);
    if (!count) return false;
    state.credit -= count;
    let end = Math.min(text.length, state.length + count);
    if (end < text.length) {
      const cluster = segmenter.segment(text.slice(state.length)).containing(count - 1);
      end = state.length + cluster.index + cluster.segment.length;
    }
    state.length = end;
  }
  state.last = now;
  if (state.length === text.length) state.credit = 0;
  return true;
}

