// React's layout-effect commit is the first point at which browser Text
// offsets are meaningful. The DOM observer remains the fallback for async
// Markdown, code highlighters and hosts without the assistant slot.
const listeners = new WeakMap();
export function observeCommits(stream, listener) {
  if (!stream) return () => {};
  listeners.set(stream, listener);
  return () => {
    if (listeners.get(stream) === listener) listeners.delete(stream);
  };
}
export function committed(stream, row) {
  if (row) listeners.get(stream)?.(row);
}
