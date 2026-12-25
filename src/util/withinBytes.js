// Count UTF-8 bytes without allocating a second copy of the input.
export function withinBytes(text, limit) {
  if (typeof text !== "string" || text.length > limit) return false;
  for (const char of text) {
    const cp = char.codePointAt(0);
    limit -= cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
    if (limit < 0) return false;
  }
  return true;
}
