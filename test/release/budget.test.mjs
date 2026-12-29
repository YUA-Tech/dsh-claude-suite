import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gzipSync} from "node:zlib";

// Final sizes are measured on disk. Module sizes are esbuild attribution
// before the final local rename pass and must not be summed as transfer bytes.
function checkBudget(name, bytes, ceiling) {
  const free = ceiling - bytes;
  assert.ok(free >= 0, name + " exceeds " + ceiling + " bytes by " + (-free));
  if (free < ceiling * .02)
    console.warn("[budget] " + name + " has " + free + " bytes left (" + (100*free/ceiling).toFixed(2) + "%)");
}
test("entry and deferred bundle budgets", () => {
  const entry=readFileSync("lib/client.js"), lazy=readFileSync("lib/client.lazy.js");
  const gzip=gzipSync(entry,{level:9}).length;
  console.log({entry:entry.length,gzip,lazy:lazy.length});
  checkBudget("entry",entry.length,690000);
  // RC2 content-search stream and workspace controls share the entry (+4 KB compressed ceiling).
  checkBudget("entry gzip",gzip,234000);
  checkBudget("lazy",lazy.length,260000);
  checkBudget("lazy gzip",gzipSync(lazy,{level:9}).length,93000);
  checkBudget("combined client",entry.length+lazy.length,940000);
  for (const file of ["usage","usageEntrance","personaControls"]) {
    const key="src/css/"+file+".css";
    for (const suffix of ["","-lazy"]) {
      const {inputs}=JSON.parse(readFileSync("test/generated/modules"+suffix+".json"));
      assert.equal(Object.hasOwn(inputs,key),!!suffix,key+" misplaced");
    }
  }
});

// Per-module ceilings keep one file from quietly absorbing a feature. A module
// that grows past its ceiling is not necessarily a problem — it is a prompt to
// either split it or raise the number here in the same commit, with the reason.
// Ceilings sit ~1-2% above the measured build so ordinary edits do not trip them.
const MODULE_CEILINGS = {
  // Claude personalization gained an in-page tab bar and label-above choice rows,
  // Keep the studio below its original budget after removing the demo UI.
  // Ceilings follow measured output and keep these UI controls in one layer.
  "main.js": [
    ["src/sidebar/components.js", 64500],
    ["src/sidebar/components/leadingControls.js", 1000],
    ["src/css/navigation.css", 34500],
    ["src/features/effort.js", 24500],
    ["src/features/surface.js", 24400],
    ["src/css/panels.css", 15000],
    ["src/css/prompts.css", 4350],
    ["src/engine/streamFade.js", 20600],
    ["src/css/motion.css", 21200],
    // Count the viewport adapter and keyed store subscriptions with their parents.
    ["src/engine/stream.js", 21200],
    ["src/engine/themeOrder.js", 1200],
    ["src/engine/chatBinding.js", 3900],
    ["src/engine/followMotion.js", 1050],
    // Include the legacy slot checks, sleep clock and React commit channel in the pacing budget.
    ["src/engine/streamPacing.js", 8200],
    ["src/css/studio.css", 19200],
    ["src/css/conversation.css", 17300],
    ["src/features/details.js", 15700],
    ["src/css/panels-chrome.css", 14900],
    ["src/features/createStudio.js", 15000],
    ["src/features/home.js", 14500],
    // One bounded observer per live subtree plus the existing continuity effects.
    ["src/features/installContinuity.js", 17600],
  ],
  "lazy.js": [
    ["src/usage/usage.js", 40500],
    ["src/features/persona.js", 29600],
    ["src/css/usage.css", 21800],
  ],
};

const MODULE_HELPERS = {
  "src/engine/stream.js": ["chatViewport"],
  "src/engine/chatBinding.js": ["chatSignals"],
  "src/engine/streamPacing.js": ["streamTiming", "streamClock", "streamCommits", "chatSlot"],
  "src/features/installContinuity.js": ["fadeBridge","streamParagraphs"],
};
test("per-module byte ceilings", () => {
  for (const [output, rows] of Object.entries(MODULE_CEILINGS)) {
    const {outputs} = JSON.parse(
      readFileSync(output === "main.js" ? "test/generated/modules.json" : "test/generated/modules-lazy.json"),
    );
    const inputs = outputs[output]?.inputs;
    assert.ok(inputs, `${output} is in the module map`);
    for (const [file, ceiling] of rows) {
      const base = inputs[file]?.bytesInOutput;
      assert.notEqual(base, undefined, `${file} is still bundled into ${output}`);
      const bytes = (MODULE_HELPERS[file] ?? []).reduce((total, name) =>
        total + inputs["src/engine/"+name+".js"].bytesInOutput, base);
      checkBudget(file,bytes,ceiling);
    }
  }
});

test("the sidebar module stays under one directory-wide ceiling", () => {
  const {outputs} = JSON.parse(readFileSync("test/generated/modules.json"));
  const inputs = outputs["main.js"].inputs;
  const family = Object.entries(inputs).filter(([file]) =>
    file.startsWith("src/sidebar/components"),
  );
  const total = family.reduce((sum, [, {bytesInOutput}]) => sum + bytesInOutput, 0);
  // Splitting a file must not grow the feature: the directory is budgeted as one.
  assert.ok(family.length >= 8, "the sidebar module is split into a directory");
  // Includes RC2 search, projection and workspace-header adapters.
  checkBudget("sidebar components",total,72200);
});

test("stream and usage budgets include all extracted helpers",()=>{
 // Recalibrated (~3% headroom) after audit fixes, stream pacing and iOS 26 switch/corner upgrades.
 for(const [suffix,chunk,files,limit] of [
 ["","main.js",["engine/streamFade","engine/revealTiming","engine/streamGraphemes","engine/createStreamIndex"],22000],
 ["-lazy","lazy.js",["usage/usage","usage/createCardMount","usage/createUsageRenderer","usage/tokenWriter"],42000],
 ]){
 const inputs=JSON.parse(readFileSync("test/generated/modules"+suffix+".json")).outputs[chunk].inputs;
 const bytes=files.reduce((total,file)=>total+inputs["src/"+file+".js"].bytesInOutput,0);
 checkBudget(files[0]+" family",bytes,limit);
 }
});

test("CSS delivery preserves at-rules and every dictionary entry", async () => {
  const {cssChars,cssWords,encodeCss,expandCss}=await import("../../tools/build/cssCodec.mjs");
  assert.equal(new Set(cssChars).size,cssWords.length);
  const sample="@media screen{@container hero (width < 400px){@-webkit-keyframes pulse{}}}"+cssWords.join(" ");
  assert.equal(expandCss(encodeCss(sample)),sample);
});
