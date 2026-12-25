import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import init from "../../src/features/createStudio.js";

test("studio retains editable sliders and individual switches without a demo player",()=>{
  const studio=init()();
  const nodes=[];
  const react={
    useState:value=>[value,()=>{}],
    useEffect(){},
    createElement(type,props,...children){
      const node={type,...props,children};
      nodes.push(node);
      return node;
    }
  };
  studio.Panel({react});
  assert.equal(nodes.filter(el=>el.type==="range").length,2);
  assert.ok(nodes.filter(el=>el.role==="switch").length>8);
  assert.ok(nodes.some(el=>el.type==="textarea"));
  assert.ok(!nodes.some(el=>el.type==="select" || el["data-demo"]));
  assert.doesNotMatch(JSON.stringify(nodes),/预览|重播|慢放/);
});

test("studio presets are a capsule slider wired to the shared glide ref", () => {
  const studio = init()();
  const nodes = [];
  const react = {
    useState: (value) => [value, () => {}],
    useEffect() {},
    createElement(type, props, ...children) {
      const node = { type, ...props, children };
      nodes.push(node);
      return node;
    },
  };
  studio.Panel({ react });
  const pills = nodes.find((node) => node.className === "csp-pills cs-studio-presets");
  assert.ok(pills, "the preset group uses the shared capsule classes");
  assert.equal(typeof pills.ref, "function", "capsuleRef attaches the selection capsule");
  assert.equal(pills.role, "group");
  const presets = pills.children;
  assert.deepEqual(presets.map((node) => node.children[0]), ["轻柔", "自然", "利落"]);
  assert.ok(presets.every((node) => node.className.includes("csp-pill")), "each preset is a capsule segment");
  assert.equal(presets.filter((node) => node["aria-pressed"]).length, 1);
  assert.match(presets.find((node) => node["aria-pressed"]).className, /\bis-on\b/);
  const layout = readFileSync(new URL("../../src/css/personaLayout.css", import.meta.url), "utf8");
  assert.match(layout, /\.cs-studio>\.csp-pills\s*\{/);
  assert.match(layout, /\.csp-pill\.is-on/);
});
