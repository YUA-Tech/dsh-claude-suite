// Each integer uses 5 payload bits per printable character. Even values
// denote a singleton gap, odd values have a second integer for the span.
export function expandRanges(data) {
  if (data.startsWith("U+")) return data;
  let pos = 0, next = 0;
  function read() {
    let value = 0, shift = 0, digit;
    do {
      digit = data.charCodeAt(pos++) - 40;
      value |= (digit & 31) << shift;
      shift += 5;
    } while (digit >= 32);
    return value;
  }
  const ranges = [];
  while (pos < data.length) {
    const gap = read();
    const start = next + (gap >>> 1);
    const end = start + ((gap & 1) ? read() : 0);
    ranges.push("U+" + start.toString(16) + (start === end ? "" : "-" + end.toString(16)));
    next = end + 1;
  }
  return ranges.join(",");
}
