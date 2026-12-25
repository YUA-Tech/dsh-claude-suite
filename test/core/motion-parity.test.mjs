import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { expandCss } from "../../tools/build/cssCodec.mjs";
import initPolicy from "../../src/features/policy.js";

const CSS = new URL("../../src/css/tokens.css", import.meta.url);
const MAX_SHORTER = 0.88;

const readTokens = () => {
  const css = readFileSync(CSS, "utf8");
  const map = new Map();
  for (const m of css.matchAll(/(--claude-motion-[a-z-]+):(\d+)ms/g)) {
    map.set(m[1], Number(m[2]));
  }
  return map;
};

test("every exit is within 12% of its enter", () => {
  const tokens = readTokens();
  const pairs = [...tokens.keys()]
    .filter((k) => k.endsWith("-enter"))
    .map((k) => [k, k.replace(/-enter$/, "-exit")])
    .filter(([, exit]) => tokens.has(exit));

  assert.ok(pairs.length >= 5, `expected several enter/exit pairs, saw ${pairs.length}`);
  const bad = [];
  for (const [enter, exit] of pairs) {
    const ratio = tokens.get(exit) / tokens.get(enter);
    if (ratio < MAX_SHORTER || ratio > 1.001) {
      bad.push(`${enter} ${tokens.get(enter)}ms -> ${exit} ${tokens.get(exit)}ms = ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(bad, [], "these exits no longer mirror their enters");
});

test("the policy falls back to the token values when the stylesheet is absent", () => {
  const tokens = readTokens();
  const attached = new Set();
  const listen = (type) => attached.add(type);
  const unlisten = (type) => attached.delete(type);
  const env = {
    addEventListener: listen,
    removeEventListener: unlisten,
    document: {
      documentElement: {},
      hidden: false,
      addEventListener: listen,
      removeEventListener: unlisten,
    },
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
  };
  const media = { subscribe: () => () => {}, matches: () => false };
  const policy = initPolicy().createClaudeMotionPolicy({ env, media });

  const surface = policy.surfaceTiming();
  const page = policy.pageTiming();
  const expected = [
    ["dialog-enter", surface.enter],
    ["dialog-exit", surface.exit],
    ["veil", surface.veil],
    ["popup-enter", surface.popupEnter],
    ["popup-exit", surface.popupExit],
    ["tab-enter", page.tabEnter],
    ["tab-exit", page.tabExit],
    ["page-enter", page.pageEnter],
    ["page-exit", page.pageExit],
  ];
  const drift = [];
  for (const [name, value] of expected) {
    const token = tokens.get(`--claude-motion-${name}`);
    if (value !== token) drift.push(`${name}: fallback ${value} vs token ${token}`);
  }
  assert.deepEqual(drift, [], "a fallback used when the stylesheet is absent has drifted from the token");
  assert.equal(surface.factor, 1, "no stylesheet and no reduced motion means full speed");

  policy.dispose();
  assert.equal(attached.size, 0, "the policy released the listeners it attached");
});

import { cssMillis } from "../../src/engine/cssTime.js";
test("packed CSS durations retain milliseconds even after conversion to seconds",()=>{
  const bundle=expandCss(readFileSync(new URL("../../lib/client.js",import.meta.url),"utf8"));
  for(const [key,expected] of readTokens()){
    const raw=bundle.split(key+":")[1]?.split(";")[0].split("}")[0];
    assert.equal(cssMillis(raw,-1),expected,key);
  }
  assert.equal(cssMillis(" .32s ",99),320);
  assert.equal(cssMillis("0s",99),0);
  assert.equal(cssMillis("125ms",99),125);
  assert.equal(cssMillis("auto",99),99);
});
