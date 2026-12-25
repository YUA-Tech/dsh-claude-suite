import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import storage from "../../src/sidebar/storage.js";
import {parseConfig} from "../../src/util/parseConfig.js";
import {mountTitlebarMark} from "../../src/sidebar/titlebarMark.js";
const read = name => readFileSync(new URL("../../"+name,import.meta.url),"utf8");
test("old workspace modes converge without losing filters or density",()=>{
  for (const view of ["tree","projects","time","flat"]) {
    const prefs=storage().readSidebarPrefs({localStorage:{getItem:()=>JSON.stringify({view,archiveFilter:"only",density:"compact"})}});
    assert.equal(prefs.view,view==="tree"?"projects":view);
    assert.equal(prefs.archiveFilter,"only");
    assert.equal(prefs.density,"compact");
  }
});
test("motion studio parser still blocks duplicate keys and preserves strings",()=>{
  assert.throws(()=>parseConfig('{"tone":0,"\\u0074one":1}'),/Duplicate/);
  const text='{"x":1,"x":2}';
  assert.equal(parseConfig(JSON.stringify({text})).text,text);
});
test("only the apex hides the tick layer without removing the track",()=>{
  assert.match(read("src/css/effort.css"),/\[data-effort-apex="1"\] \.claude-effort-ticks\{opacity:0;transition:none\}/);
});
test("icon and title bar share the same spark",()=>{
  const path=read("src/features/tokens.js").match(/CLAUDE_SPARK_PATH =\s*"([^"]+)"/)[1];
  assert.ok(read("icon.svg").includes(path));
});
test("titlebar only owns its mark",()=>{
  const children=new Set();
  const element=()=>({style:{},setAttribute(){},appendChild(){},remove(){children.delete(this)}});
  const host={appendChild:x=>children.add(x)};
  const dispose=mountTitlebarMark({body:host,createElement:element,createElementNS:element,querySelector:()=>assert.fail("host menu access")},{path:"",viewBox:"0 0 24 24"});
  assert.equal(children.size,1);
  dispose();
  assert.equal(children.size,0);
});
