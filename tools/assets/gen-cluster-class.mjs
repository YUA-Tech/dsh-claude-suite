// Generate the part of the joining-character class that Unicode property escapes
// cannot express.
//
// `CLUSTER_UNIT` in src/engine/streamGraphemes.js is what decides whether a window may
// be split by offset instead of going through `Intl.Segmenter`. Most joining code
// points are `\p{M}` or `\p{Cf}` and need no help, but a handful are letters
// (Thai and Lao AM, a few Hebrew and Tai Tham marks) and Unicode adds more of them
// over time. Hand-listing them is how the Lao one was missed; this derives the list
// from the official GraphemeBreakProperty data instead.
//
//   node tools/assets/gen-cluster-class.mjs          # print the class source
//   node tools/assets/gen-cluster-class.mjs --check  # exit 1 if src/ has drifted
//
// Hangul LV/LVT syllables are deliberately absent: every Hangul join (GB6–GB8) has
// a jamo on at least one side, and the jamo ranges are already in the class, so a
// window containing a joined syllable always reaches the segmenter.

import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DATA = new URL("../../test/data/GraphemeBreakProperty.txt", import.meta.url);
const SOURCE = new URL("../../src/engine/streamGraphemes.js", import.meta.url);

// The properties that can take part in a cluster longer than one code point.
const JOINING = new Set([
  "Extend",
  "ZWJ",
  "SpacingMark",
  "Prepend",
  "Regional_Indicator",
  "L",
  "V",
  "T",
  "CR",
]);
// LV and LVT are deliberately not in the set above: every Hangul join (GB6-GB8)
// has a jamo on at least one side and the jamo are in the set, so a window that
// holds a joined syllable already reaches the segmenter. Listing the 11,172
// syllables would send every Korean reply through it for nothing.
// What the hand-written part of the class already covers without help: a
// deliberate over-approximation of everything above the BMP, so a code point a
// future Unicode version turns into a joining mark cannot split a cluster before
// the data file catches up.
//
// Emit BMP joins from the bundled property data independently of runtime Unicode tables.
const COVERED = /[\u{10000}-\u{10ffff}]/u;

function gapsFor(properties) {
  const text = readFileSync(DATA, "utf8");
  const gaps = [];
  for (const line of text.split("\n")) {
    const body = line.split("#")[0].trim();
    if (!body) continue;
    const [range, prop] = body.split(";").map((part) => part.trim());
    if (!properties.has(prop)) continue;
    const [a, b] = range.includes("..") ? range.split("..") : [range, range];
    const from = parseInt(a, 16);
    const to = parseInt(b, 16);
    for (let cp = from; cp <= to; cp++) {
      if (!COVERED.test(String.fromCodePoint(cp))) gaps.push(cp);
    }
  }
  return gaps;
}

function toRanges(gaps) {
  const ranges = [];
  // The data file lists properties in blocks, so the code points arrive out of
  // order; ranges are only merged once they are sorted.
  for (const cp of [...gaps].sort((a, b) => a - b)) {
    const last = ranges[ranges.length - 1];
    if (last && last[1] === cp - 1) last[1] = cp;
    else ranges.push([cp, cp]);
  }
  return ranges
    .map(([a, b]) =>
      a === b
        ? `\\u{${a.toString(16)}}`
        : `\\u{${a.toString(16)}}-\\u{${b.toString(16)}}`,
    )
    .join("");
}

export const clusterSource = () => toRanges(gapsFor(JOINING));
export const prependSource = () => toRanges(gapsFor(new Set(["Prepend"])));

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const cluster = clusterSource();
  const prepend = prependSource();
  if (process.argv.includes("--check")) {
    const current = readFileSync(SOURCE, "utf8");
    for (const [name, source] of [["CLUSTER_EXTRA_SOURCE", cluster], ["PREPEND_EXTRA_SOURCE", prepend]]) {
      if (!current.includes(`const ${name} = "${source}"`)) {
        console.error(`src/engine/streamGraphemes.js does not carry ${name} = "${source}"`);
        process.exit(1);
      }
    }
    console.log("the generated classes are up to date");
  } else {
    console.log(`CLUSTER_EXTRA_SOURCE = "${cluster}"`);
    console.log(`PREPEND_EXTRA_SOURCE = "${prepend}"`);
  }
}
