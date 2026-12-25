// The host paints its input mask on the sticky composer seat, and a sticky seat
// never enters the scroller's end padding. Padding the scrollport therefore
// opened a band under the status row where the transcript showed through, which
// is what the user saw as "a missing mask". These tests hold the geometry: the
// scrollport keeps no end inset, the air under the composer lives on the seat,
// and a veil covers whatever band anything else might open.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const cssDir = new URL("../../src/css/", import.meta.url);
const srcDir = new URL("../../src/", import.meta.url);
const layout = readFileSync(new URL("layout.css", cssDir), "utf8");

// Every rule in every sheet, with the at-rule chain that wraps it. Comments are
// dropped first, so a commented-out rule can never hold a test open.
function parse(css, file) {
  const src = css.replace(/\/\*[^]*?\*\//g, "");
  const out = [];
  const at = [];
  let buf = "";
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") {
      const prelude = buf.trim();
      buf = "";
      if (prelude.startsWith("@")) {
        at.push(prelude);
        continue;
      }
      let depth = 1;
      let body = "";
      let j = i + 1;
      for (; j < src.length && depth > 0; j++) {
        if (src[j] === "{") depth++;
        else if (src[j] === "}") {
          depth--;
          if (!depth) break;
        }
        body += src[j];
      }
      out.push({ file, selector: prelude, body, at: at.join(" ") });
      i = j;
    } else if (ch === "}") {
      if (at.length) at.pop();
      buf = "";
    } else {
      buf += ch;
    }
  }
  return out;
}

const sheets = [cssDir, srcDir].flatMap((dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".css"))
    .map((f) => ({ file: f, url: new URL(f, dir) })),
);
const rules = sheets.flatMap(({ file, url }) => parse(readFileSync(url, "utf8"), file));

const scrollportRules = () =>
  rules.filter((r) => /\[data-conversation-scroll\]/.test(r.selector));

test("the suite ships at least the sheets these rules live in", () => {
  assert.ok(sheets.length >= 20, `expected the full sheet set, saw ${sheets.length}`);
  assert.ok(scrollportRules().length >= 1, "no rule targets the scrollport at all");
});

test("no sheet gives the scrollport an end inset", () => {
  const offenders = scrollportRules().filter(({ body }) => {
    const shorthand = body.match(/padding-block\s*:\s*([^;]*)/);
    if (shorthand && shorthand[1].trim().split(/\s+/).length > 1) return true;
    const end = body.match(/padding-(?:block-end|bottom)\s*:\s*([^;]*)/);
    return Boolean(end) && !/^0(px)?\b/.test(end[1].trim());
  });
  assert.deepEqual(
    offenders.map((r) => `${r.file}: ${r.selector}`),
    [],
    "a sticky seat cannot enter the scroller's end padding, so any end inset leaks the transcript",
  );
});

test("the transcript keeps its start inset", () => {
  const rule = scrollportRules().find((r) => r.at === "" && /padding-block-start/.test(r.body));
  assert.ok(rule, "the scrollport lost its start inset");
  assert.match(rule.body, /padding-block-start:\s*var\(--claude-gap-block\)/);
  const narrow = scrollportRules().find((r) => r.at !== "");
  assert.ok(narrow, "the narrow-viewport override is gone");
  assert.match(narrow.body, /padding-block-start:\s*var\(--claude-gap-related\)/);
});

test("the air under the composer sits on the seat, in the active phase only", () => {
  const padded = rules.filter(
    (r) => /\[data-composer-seat\](?!::)/.test(r.selector) && /padding/.test(r.body),
  );
  assert.ok(padded.length >= 1, "the seat lost its air");
  for (const rule of padded) {
    assert.match(
      rule.selector,
      /\[data-content-phase="active"\]/,
      `${rule.file}: the seat must not be padded outside the active phase`,
    );
    assert.match(rule.body, /padding-block-end:\s*var\(--claude-gap-section\)/);
  }
});

test("the veil under the seat covers any band and stays out of the way", () => {
  const veil = rules.find((r) => /\[data-composer-seat\]::after/.test(r.selector));
  assert.ok(veil, "the veil is gone");
  const body = veil.body;
  assert.match(body, /content:\s*""/, "a veil with no content paints nothing");
  assert.match(body, /position:\s*absolute/);
  assert.match(body, /top:\s*100%/, "the veil starts where the seat ends");
  assert.match(body, /inset-inline:\s*0/, "the veil spans the seat's width");
  assert.match(body, /height:\s*\d+px/);
  assert.match(body, /background:\s*var\(--dsw-alias-bg-base\)/, "the veil is the pane's own base");
  assert.match(body, /pointer-events:\s*none/, "the veil must not swallow clicks");
  assert.match(body, /z-index:\s*-1/, "the veil paints behind a control that overflows the seat");
});

test("the veil is skipped where a view elects a composer overlay", () => {
  const veil = rules.find((r) => /\[data-composer-seat\]::after/.test(r.selector));
  assert.match(
    veil.selector,
    /:not\(:has\(\[data-conversation-composer-overlay\]\)\)/,
    "an overlay seat is absolute against the padding box and has no band to cover",
  );
  assert.match(veil.selector, /\[data-content-phase="active"\]/, "hero and settling phases keep no veil");
  assert.equal(veil.at, "", "the veil must not sit behind a media group the surfaces engine rebinds");
  assert.ok(layout.includes("[data-composer-seat]::after"), "the veil lives with the conversation layout");
});
