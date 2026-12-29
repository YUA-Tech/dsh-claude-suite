import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import initHeroTitleMotion from "../../src/features/heroTitleMotion.js";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("hero title motion is real GSAP SplitText, deferred and opt-in", () => {
  const source = read("../../src/features/heroTitleMotion.js");
  assert.ok(source.includes('import { gsap } from "gsap";'));
  assert.ok(source.includes('import { SplitText } from "gsap/SplitText";'));
  assert.ok(source.includes("gsap.registerPlugin(SplitText)"));
  assert.ok(source.includes("SplitText.create(target"));
  for (const option of ["type: \"lines,words,chars\"", "mask: \"lines\"", "aria: \"auto\"", "autoSplit: false", "onSplit(self)"])
    assert.ok(source.includes(option), "SplitText option is present: " + option);
  assert.ok(source.includes("split.revert()") && source.includes("split.kill()"), "both revert and text-rewrite cleanup exist");
  const lazy = read("../../src/lazy.js");
  assert.ok(lazy.includes('import initHeroTitleMotion from "./features/heroTitleMotion.js"'));
  assert.ok(lazy.includes("  initHeroTitleMotion,"), "the controller is exported by the deferred chunk only");
  const entry = read("../../lib/client.js");
  assert.equal(entry.includes("SplitText.create"), false, "GSAP SplitText must not be in the entry bundle");
  const greeting = read("../../src/features/greetings.js");
  assert.ok(greeting.includes("chunk.initHeroTitleMotion()({ env, studio })"), "greetings calls the factory and takes the controller (not the factory function itself)");
  assert.ok(!greeting.includes("chunk.initHeroTitleMotion({ env, studio })"), "a missing () would make revert undefined");
  for (const marker of ['import { ensureLazy } from "../engine/lazy.js";', "data-cs-title-pending", "titleMotion?.revert(b)", "titleMotion?.sync(b)", "titleMotion?.dispose()"])
    assert.ok(greeting.includes(marker), "greeting integration marker: " + marker);
  assert.doesNotMatch(greeting,/if \(b\) titleMotion/,"also release the previous target on a null lookup");
  assert.ok(read("../../src/css/shell.css").includes("data-cs-title-motion"), "SplitText mask/char styles are present");
});

test("gsap is pinned as a dev dependency, with its license-bearing package in the lock graph", () => {
  const pkg = JSON.parse(read("../../package.json"));
  const lock = JSON.parse(read("../../package-lock.json"));
  assert.equal(pkg.devDependencies.gsap, "3.15.1");
  assert.equal(lock.packages[""].devDependencies.gsap, "3.15.1");
  assert.equal(lock.packages["node_modules/gsap"].version, "3.15.1");
  const chunk = read("../../lib/client.lazy.js");
  for (const name of ["GSAP", "CSSPlugin", "SplitText"]) {
    const notice = chunk.match(/\/\*![\s\S]*?\*\//g)?.find(comment => comment.includes(name + " " + pkg.devDependencies.gsap));
    assert.ok(notice?.includes("GreenSock") && notice.includes("https://gsap.com/standard-license"), name + " license missing");
  }
  assert.equal(pkg.dependencies.gsap, undefined, "the runtime dependency is the bundled chunk, not a host install");
});

test("hero title controller stays inert while the home motion gate is closed", () => {
  const seen = new Set();
  const docEl = { setAttribute: (k, v) => seen.add(k + "=" + v), removeAttribute: (k) => seen.delete(k) };
  let subscribed = null, unsubscribed = false;
  const controller = initHeroTitleMotion()({
    env: { document: { documentElement: docEl } },
    studio: { blocked: () => true, speed: () => 1, subscribe(fn) { subscribed = fn; return () => { unsubscribed = true; }; } },
  });
  assert.equal(typeof subscribed, "function");
  controller.sync({ isConnected: true, textContent: "主人，晚饭后写点代码？", closest: () => null });
  assert.equal([...seen].some((x) => x.startsWith("data-cs-title-motion")), false, "a closed gate never splits or hides text");
  controller.dispose();
  assert.equal(unsubscribed, true);
});
