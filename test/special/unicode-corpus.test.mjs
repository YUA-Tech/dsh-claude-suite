import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { graphemesIn } from "../../src/engine/streamGraphemes.js";
import { clusterSource, prependSource } from "../../tools/assets/gen-cluster-class.mjs";

// The official Unicode data, kept apart from the everyday stream tests: these
// read the vendored GraphemeBreakTest / GraphemeBreakProperty files and compare
// every window of every string, so they run when the segmentation code or the
// vendored data changes rather than on every edit.

test("the windowed segmentation agrees with Intl.Segmenter on the UAX #29 test data", () => {
  // The official GraphemeBreakTest (Unicode 18.0.0) is the standard the safe
  // boundary has to survive, so it is checked here rather than by adding
  // characters one at a time. Every non-empty window of every string is compared,
  // because a boundary that is wrong only shows up in a window that starts or ends
  // inside a cluster.
  const file = fileURLToPath(new URL("../data/GraphemeBreakTest.txt", import.meta.url));
  const lines = readFileSync(file, "utf8").split("\n");
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let strings = 0;
  let windows = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const body = trimmed.split("#")[0].trim();
    if (!body) continue;
    let text = "";
    for (const part of body.split(/\s+/).filter(Boolean)) {
      if (part === "\u00f7" || part === "\u00d7") continue;
      text += String.fromCodePoint(parseInt(part, 16));
    }
    if (!text) continue;
    strings++;
    const clusters = [];
    for (const seg of segmenter.segment(text)) clusters.push([seg.index, seg.index + seg.segment.length]);
    for (let from = 0; from <= text.length; from++) {
      for (let to = from + 1; to <= text.length; to++) {
        windows++;
        const want = clusters.filter(([s, e]) => e > from && s < to);
        const got = graphemesIn(text, from, to);
        assert.equal(got.length, want.length, `window [${from},${to}) of ${body}`);
        for (let i = 0; i < want.length; i++) {
          assert.deepEqual(got[i], want[i], `window [${from},${to}) of ${body}`);
        }
      }
    }
  }
  assert.ok(strings > 800, `only ${strings} strings were read from the test data`);
  assert.ok(windows > 3000, `only ${windows} windows were checked`);
});

test("the joining class is derived from the official property data", () => {
  // The class decides whether a window may be split by offset. Hand-listing its
  // members is how Lao AM (U+0EB3) came to be split in half; the list is generated
  // from GraphemeBreakProperty.txt and checked here, so a Unicode update cannot
  // leave the class behind.
  const source = readFileSync(new URL("../../src/engine/streamGraphemes.js", import.meta.url), "utf8");
  assert.ok(source.includes(`const CLUSTER_EXTRA_SOURCE = "${clusterSource()}"`), "cluster class is current");
  assert.ok(source.includes(`const PREPEND_EXTRA_SOURCE = "${prependSource()}"`), "prepend class is current");

  // And the class really covers every joining code point the data names.
  const data = readFileSync(new URL("../data/GraphemeBreakProperty.txt", import.meta.url), "utf8");
  const joining = new Set(["Extend", "ZWJ", "SpacingMark", "Prepend", "Regional_Indicator", "L", "V", "T", "CR"]);
  const base = /[\p{M}\p{Cf}\u{10000}-\u{10ffff}]/u;
  const extra = new RegExp(`[${clusterSource()}]`, "u");
  let checked = 0;
  for (const line of data.split("\n")) {
    const body = line.split("#")[0].trim();
    if (!body) continue;
    const [range, prop] = body.split(";").map((part) => part.trim());
    if (!joining.has(prop)) continue;
    const [a, b] = range.includes("..") ? range.split("..") : [range, range];
    for (let cp = parseInt(a, 16); cp <= parseInt(b, 16); cp++) {
      checked++;
      const ch = String.fromCodePoint(cp);
      assert.ok(
        base.test(ch) || extra.test(ch),
        `U+${cp.toString(16).toUpperCase()} (${prop}) can join a cluster but no class matches it`,
      );
    }
  }
  assert.ok(checked > 1000, `only ${checked} joining code points were checked`);
});

test("the official break marks are honoured wherever the runtime agrees with them", () => {
  // The vendored data is Unicode 18.0.0; the runtime is whatever ICU the host
  // ships (Unicode 17 on Node 22). Where the two disagree the implementation
  // follows the runtime, because that is what shapes the text. This compares the
  // implementation with the official ÷/× marks on every string the runtime agrees
  // with, and counts the strings where it does not, so the version gap is a
  // measured number rather than a silent one.
  const file = fileURLToPath(new URL("../data/GraphemeBreakTest.txt", import.meta.url));
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let agreed = 0;
  let divergent = 0;
  const examples = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const body = trimmed.split("#")[0].trim();
    if (!body) continue;
    const boundaries = [];
    let text = "";
    for (const part of body.split(/\s+/).filter(Boolean)) {
      if (part === "\u00f7") {
        boundaries.push(text.length);
        continue;
      }
      if (part === "\u00d7") continue;
      text += String.fromCodePoint(parseInt(part, 16));
    }
    if (boundaries[boundaries.length - 1] !== text.length) boundaries.push(text.length);
    const official = [];
    for (let i = 0; i + 1 < boundaries.length; i++) official.push([boundaries[i], boundaries[i + 1]]);
    const runtime = [];
    for (const seg of segmenter.segment(text)) runtime.push([seg.index, seg.index + seg.segment.length]);
    if (JSON.stringify(official) !== JSON.stringify(runtime)) {
      divergent++;
      if (examples.length < 3) examples.push(body);
      continue;
    }
    agreed++;
    assert.deepEqual(graphemesIn(text, 0, text.length), official, `official marks for ${body}`);
  }
  assert.ok(agreed > 800, `only ${agreed} strings agreed with the runtime`);
  // The gap is the Unicode 18 additions this runtime does not know yet.
  assert.ok(divergent <= 20, `${divergent} strings disagree with the runtime: ${examples.join(" | ")}`);
});

