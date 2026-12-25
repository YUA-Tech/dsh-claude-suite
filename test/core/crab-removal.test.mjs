import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

test("pixel-crab module, settings, styles, resources, and asset tools are removed", () => {
  for (const path of [
    "src/mascot",
    "src/features/mascot.js",
    "src/css/mascot.css",
    "test/core/mascot.test.mjs",
    "test/special/crab-assets.test.mjs",
    "tools/assets/refine-crab.mjs",
    "tools/assets/sculpt-crab.mjs",
    "tools/assets/png.mjs",
  ]) assert.equal(existsSync(path), false, path + " should stay removed");
  for (const file of ["src/main.js", "src/lazy.js", "src/app/entry.js", "src/app/moduleContracts.js", "src/features/persona.js", "src/features/preferences.js", "src/engine/selectors.js", "src/engine/style.js", "src/features/installContinuity.js"]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /mascot|crab|像素小螃蟹|小螃蟹动画/i, file);
  }
});
