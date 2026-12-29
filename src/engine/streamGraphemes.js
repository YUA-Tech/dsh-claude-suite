const graphemeSegmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

// A code unit that can take part in a grapheme cluster longer than itself.
// Everything not matched here is a base character, and two neighbouring bases are
// always separate clusters — so their boundaries are simply their offsets.
//
// The class is derived, not hand-listed. `\p{M}` and `\p{Cf}` hold most joining
// code points; everything else the standard names is generated from the official
// GraphemeBreakProperty data by `tools/assets/gen-cluster-class.mjs`, because hand-listing
// them is exactly how Lao AM (U+0EB3) was missed and split in half. The generated
// sources below are checked against the data by the test suite, so a Unicode
// update cannot leave the class behind.
//
// Two deliberate over-approximations stay: everything above the BMP, so a code
// point a future Unicode version turns into a joining mark cannot split a cluster
// before the data catches up; and Hangul LV/LVT syllables are *not* listed, because
// every Hangul join has a jamo on one side and the jamo are listed. Sending more
// text to the real segmenter costs speed and nothing else; missing a joining unit
// would split a cluster in half.
const CLUSTER_EXTRA_SOURCE = "\u{d}\u{300}-\u{36f}\u{483}-\u{489}\u{591}-\u{5bd}\u{5bf}\u{5c1}-\u{5c2}\u{5c4}-\u{5c5}\u{5c7}-\u{5c9}\u{600}-\u{605}\u{610}-\u{61a}\u{64b}-\u{65f}\u{670}\u{6d6}-\u{6dd}\u{6df}-\u{6e4}\u{6e7}-\u{6e8}\u{6ea}-\u{6ed}\u{70f}\u{711}\u{730}-\u{74a}\u{7a6}-\u{7b0}\u{7eb}-\u{7f3}\u{7fd}\u{816}-\u{819}\u{81b}-\u{823}\u{825}-\u{827}\u{829}-\u{82d}\u{859}-\u{85b}\u{890}-\u{891}\u{897}-\u{89f}\u{8ca}-\u{903}\u{93a}-\u{93c}\u{93e}-\u{94f}\u{951}-\u{957}\u{962}-\u{963}\u{981}-\u{983}\u{9bc}\u{9be}-\u{9c4}\u{9c7}-\u{9c8}\u{9cb}-\u{9cd}\u{9d7}\u{9e2}-\u{9e3}\u{9fe}\u{a01}-\u{a03}\u{a3c}\u{a3e}-\u{a42}\u{a47}-\u{a48}\u{a4b}-\u{a4d}\u{a51}\u{a70}-\u{a71}\u{a75}\u{a81}-\u{a83}\u{abc}\u{abe}-\u{ac5}\u{ac7}-\u{ac9}\u{acb}-\u{acd}\u{ae2}-\u{ae3}\u{afa}-\u{aff}\u{b01}-\u{b03}\u{b3c}\u{b3e}-\u{b44}\u{b47}-\u{b48}\u{b4b}-\u{b4d}\u{b53}-\u{b57}\u{b62}-\u{b63}\u{b82}\u{bbe}-\u{bc2}\u{bc6}-\u{bc8}\u{bca}-\u{bcd}\u{bd7}\u{c00}-\u{c04}\u{c3c}\u{c3e}-\u{c44}\u{c46}-\u{c48}\u{c4a}-\u{c4d}\u{c55}-\u{c56}\u{c62}-\u{c63}\u{c81}-\u{c83}\u{cbc}\u{cbe}-\u{cc4}\u{cc6}-\u{cc8}\u{cca}-\u{ccd}\u{cd5}-\u{cd6}\u{ce2}-\u{ce3}\u{cf3}\u{d00}-\u{d03}\u{d3b}-\u{d3c}\u{d3e}-\u{d44}\u{d46}-\u{d48}\u{d4a}-\u{d4e}\u{d57}\u{d62}-\u{d63}\u{d81}-\u{d83}\u{dca}\u{dcf}-\u{dd4}\u{dd6}\u{dd8}-\u{ddf}\u{df2}-\u{df3}\u{e31}\u{e33}-\u{e3a}\u{e47}-\u{e4e}\u{eb1}\u{eb3}-\u{ebc}\u{ec8}-\u{ece}\u{f18}-\u{f19}\u{f35}\u{f37}\u{f39}\u{f3e}-\u{f3f}\u{f71}-\u{f84}\u{f86}-\u{f87}\u{f8d}-\u{f97}\u{f99}-\u{fbc}\u{fc6}\u{102d}-\u{1037}\u{1039}-\u{103e}\u{1056}-\u{1059}\u{105e}-\u{1060}\u{1071}-\u{1074}\u{1082}\u{1084}-\u{1086}\u{108d}\u{109d}\u{1100}-\u{11ff}\u{135d}-\u{135f}\u{1712}-\u{1715}\u{1732}-\u{1734}\u{1752}-\u{1753}\u{1772}-\u{1773}\u{17b4}-\u{17d3}\u{17dd}\u{180b}-\u{180d}\u{180f}\u{1885}-\u{1886}\u{18a9}\u{1920}-\u{192b}\u{1930}-\u{193b}\u{1a17}-\u{1a1b}\u{1a55}-\u{1a5e}\u{1a60}\u{1a62}\u{1a65}-\u{1a7c}\u{1a7f}\u{1ab0}-\u{1af0}\u{1b00}-\u{1b04}\u{1b34}-\u{1b44}\u{1b6b}-\u{1b73}\u{1b80}-\u{1b82}\u{1ba1}-\u{1bad}\u{1be6}-\u{1bf3}\u{1c24}-\u{1c37}\u{1cd0}-\u{1cd2}\u{1cd4}-\u{1ce8}\u{1ced}\u{1cf4}\u{1cf7}-\u{1cf9}\u{1dc0}-\u{1dff}\u{200c}-\u{200d}\u{20d0}-\u{20f0}\u{2cef}-\u{2cf1}\u{2d7f}\u{2de0}-\u{2dff}\u{302a}-\u{302f}\u{3099}-\u{309a}\u{a66f}-\u{a672}\u{a674}-\u{a67d}\u{a69e}-\u{a69f}\u{a6f0}-\u{a6f1}\u{a802}\u{a806}\u{a80b}\u{a823}-\u{a827}\u{a82c}\u{a880}-\u{a881}\u{a8b4}-\u{a8c5}\u{a8e0}-\u{a8f1}\u{a8ff}\u{a926}-\u{a92d}\u{a947}-\u{a953}\u{a960}-\u{a97c}\u{a980}-\u{a983}\u{a9b3}-\u{a9c0}\u{a9e5}\u{aa29}-\u{aa36}\u{aa43}\u{aa4c}-\u{aa4d}\u{aa7c}\u{aab0}\u{aab2}-\u{aab4}\u{aab7}-\u{aab8}\u{aabe}-\u{aabf}\u{aac1}\u{aaeb}-\u{aaef}\u{aaf5}-\u{aaf6}\u{abe3}-\u{abea}\u{abec}-\u{abed}\u{d7b0}-\u{d7c6}\u{d7cb}-\u{d7fb}\u{fb1e}\u{fe00}-\u{fe0f}\u{fe20}-\u{fe2f}\u{ff9e}-\u{ff9f}";
// Prepend characters that are not `\p{M}` or `\p{Cf}`: they forbid a break after
// themselves whatever follows, so a boundary may not be assumed in front of them.
const PREPEND_EXTRA_SOURCE = "\u{600}-\u{605}\u{6dd}\u{70f}\u{890}-\u{891}\u{8e2}\u{d4e}";
const CLUSTER_UNIT = new RegExp(
  `[\\p{M}\\p{Cf}\\u{10000}-\\u{10ffff}${CLUSTER_EXTRA_SOURCE}]`,
  "u",
);
const PREPEND_UNIT = new RegExp(`[${PREPEND_EXTRA_SOURCE}]`, "u");

// O(1) BMP joining/surrogate bitset derived from CLUSTER_EXTRA_SOURCE plus the
// BMP \p{M}/\p{Cf} code units and UTF-16 surrogates. Plain BMP runs (ASCII, CJK,
// Latin) clear every bit in one table lookup with zero RegExp or slice work.
const BMP_JOIN = (() => {
  const bits = new Uint8Array(8192);
  const mark = (from, to = from) => {
    for (let c = from; c <= to; c++) bits[c >> 3] |= 1 << (c & 7);
  };
  for (let index = 0; index < CLUSTER_EXTRA_SOURCE.length; ) {
    const a = CLUSTER_EXTRA_SOURCE.charCodeAt(index);
    if (index + 2 < CLUSTER_EXTRA_SOURCE.length && CLUSTER_EXTRA_SOURCE.charCodeAt(index + 1) === 0x2d) {
      mark(a, CLUSTER_EXTRA_SOURCE.charCodeAt(index + 2));
      index += 3;
    } else {
      mark(a);
      index += 1;
    }
  }
  mark(0xd800, 0xdfff);
  for (const pair of [
    [0xad], [0x61c], [0x102b, 0x102c], [0x1038], [0x1062, 0x1064], [0x1067, 0x106d],
    [0x1083], [0x1087, 0x108c], [0x108f], [0x109a, 0x109c], [0x180e], [0x1a61],
    [0x1a63, 0x1a64], [0x200b], [0x200e, 0x200f], [0x202a, 0x202e], [0x2060, 0x2064],
    [0x2066, 0x206f], [0xaa7b], [0xaa7d], [0xfeff], [0xfff9, 0xfffb],
  ]) {
    mark(pair[0], pair[1] ?? pair[0]);
  }
  return bits;
})();

function isJoinCode(code) {
  return (BMP_JOIN[code >> 3] & (1 << (code & 7))) !== 0;
}

// A position is a guaranteed grapheme boundary when the code point before it
// cannot reach across it and the code point at it cannot reach back: neither is
// a joining unit, and the one before is not a Prepend. Scanning to such a
// position is what replaces a fixed look-behind window — a ZWJ chain, a run of
// flags or a long combining sequence is as long as it is, and a constant that
// cuts it is a bug waiting for the first long enough input.
function boundaryBefore(text, index) {
  if (index <= 0) return 0;
  let before = index - 1;
  const unit = text.charCodeAt(before);
  if (unit >= 0xdc00 && unit <= 0xdfff && before > 0) {
    const high = text.charCodeAt(before - 1);
    if (high >= 0xd800 && high <= 0xdbff) before -= 1;
  }
  return before;
}

function boundaryAfter(text, index) {
  const cp = text.codePointAt(index);
  return cp === undefined ? index : index + (cp > 0xffff ? 2 : 1);
}

function isBoundary(text, index) {
  if (index <= 0 || index >= text.length) return true;
  const leftCode = text.charCodeAt(index - 1);
  const rightCode = text.charCodeAt(index);
  if (!isJoinCode(leftCode) && !isJoinCode(rightCode)) return true;
  // Inside a surrogate pair: neither half is a cluster of its own, and the regex
  // classes below describe code points, so a lone surrogate looks like a base.
  if (leftCode >= 0xd800 && leftCode <= 0xdbff && rightCode >= 0xdc00 && rightCode <= 0xdfff) {
    return false;
  }
  const before = boundaryBefore(text, index);
  const at = boundaryAfter(text, index);
  const left = text.slice(before, index);
  return !CLUSTER_UNIT.test(left) && !PREPEND_UNIT.test(left) && !CLUSTER_UNIT.test(text.slice(index, at));
}

function safeStart(text, from) {
  let start = from;
  while (start > 0 && !isBoundary(text, start)) start = boundaryBefore(text, start);
  return start;
}

function safeEnd(text, to) {
  let end = to;
  while (end < text.length && !isBoundary(text, end)) end = boundaryAfter(text, end);
  return end;
}

// Most CJK and Latin boundaries need no allocation. In a joining run
// keep all the context necessary for flags, combining marks and ZWJ chains.
export function revealEnd(text, end, segmenter) {
  if (isBoundary(text, end)) return end;
  const start = safeStart(text, end - 1);
  const cluster = segmenter.segment(text.slice(start, safeEnd(text, end))).containing(end - start - 1);
  return start + cluster.index + cluster.segment.length;
}

// Grapheme clusters of `text` that intersect [from, to), each as a whole [start,
// end) pair. A cluster straddling either edge is returned entire: cutting one in
// half is what this function exists to prevent. Nothing that starts at or after
// `to` is returned, which is what makes the window a window.
export function graphemesIn(text, from, to) {
  const out = [];
  scanGraphemes(text, from, to, (start, end) => out.push([start, end]));
  return out;
}

// The same walk, without building the array. A burst of a few hundred characters
// would otherwise allocate one pair per grapheme before a single range exists.
export function scanGraphemes(text, from, to, emit) {
  if (!text || from >= to) return;
  const length = text.length;
  let start = Math.min(length, Math.max(0, from));
  let end = Math.min(length, Math.max(start, to));
  // A window that ends inside a surrogate pair would split it in the fast path,
  // and the classes below describe code points, so both edges are moved onto a
  // code point boundary before anything else looks at them.
  if (start > 0 && start < length) {
    const unit = text.charCodeAt(start - 1);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = text.charCodeAt(start);
      if (next >= 0xdc00 && next <= 0xdfff) start -= 1;
    }
  }
  if (end > 0 && end < length) {
    const unit = text.charCodeAt(end - 1);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      // Only a real pair reaches across the edge. A lone high surrogate is a
      // cluster of its own, and extending the window past it would hand back a
      // cluster that starts at or after `to`.
      const next = text.charCodeAt(end);
      if (next >= 0xdc00 && next <= 0xdfff) end += 1;
    }
  }
  if (start > 0) start = safeStart(text, start);
  if (start >= end) return;
  // The window is extended to a real boundary on the right before the fast path
  // is considered: a cluster that straddles `to` would otherwise be cut by an
  // offset split that never saw the code point on the other side.
  const stop = safeEnd(text, end);
  if (!graphemeSegmenter) {
    fallbackClusters(text, start, stop, emit);
    return;
  }
  let hasJoin = false;
  for (let i = start; i < stop; i++) {
    if (isJoinCode(text.charCodeAt(i))) {
      hasJoin = true;
      break;
    }
  }
  // No code unit in [start, stop) is a surrogate, joining mark, or prepend:
  // every UTF-16 unit is its own standalone grapheme cluster.
  if (!hasJoin) {
    for (let i = start; i < end; i++) emit(i, i + 1);
    return;
  }
  const probe = text.slice(start, stop);
  for (const seg of graphemeSegmenter.segment(probe)) {
    const segStart = start + seg.index;
    const segEnd = segStart + seg.segment.length;
    if (segEnd <= from) continue;
    if (segStart >= to) break;
    emit(segStart, segEnd);
  }
}

// The walk used when the environment has no `Intl.Segmenter`. It cannot know the
// standard's rules, so it applies the only three that matter for not cutting a
// cluster in half: a joining unit never begins a cluster, a Prepend never ends
// one, and CR keeps LF. Everything else is one code point. Over-merging a run of
// flags or an emoji sequence into the cluster in front of it is the safe direction
// to be wrong in; the browser's own shaping still decides how the characters are
// drawn.
export function fallbackClusters(text, start, end, emit) {
  let i = start;
  while (i < end) {
    const firstStep = text.codePointAt(i) > 0xffff ? 2 : 1;
    let prev = text.slice(i, i + firstStep);
    let j = i + firstStep;
    // The walk may run past the window: a cluster that starts inside it can reach
    // beyond its end, and cutting it there is exactly what this must not do.
    while (j < text.length) {
      const nextStep = text.codePointAt(j) > 0xffff ? 2 : 1;
      const next = text.slice(j, j + nextStep);
      if (!CLUSTER_UNIT.test(next) && !PREPEND_UNIT.test(prev) && !(prev === "\r" && next === "\n")) break;
      prev = next;
      j += nextStep;
    }
    emit(i, j);
    i = j;
  }
}

export function segmentGraphemeRanges(text) {
  if (!text) return [];
  if (!graphemeSegmenter) {
    const out = [];
    fallbackClusters(text, 0, text.length, (start, end) => out.push([start, end]));
    return out;
  }
  const out = [];
  for (const seg of graphemeSegmenter.segment(text)) {
    out.push([seg.index, seg.index + seg.segment.length]);
  }
  return out;
}

