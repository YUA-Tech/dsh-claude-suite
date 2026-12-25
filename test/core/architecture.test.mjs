import test from "node:test";
import assert from "node:assert/strict";
import initGeometry from "../../src/engine/geometry.js";
import initStyle from "../../src/engine/style.js";
import initResources from "../../src/engine/resources.js";
import { layoutTargets } from "../../src/engine/layoutTargets.js";
import { bindSurfaceSheets } from "../../src/engine/surfaces.js";

test("style writes invalidate geometry once, unchanged values reuse the frame", () => {
  const g = initGeometry().createGeometryCore(() => true);
  const style = initStyle().createStyleCore(() => true, g.invalidate);
  let width = "1",
    reads = 0;
  const el = {
    getBoundingClientRect() {
      reads++;
      return { width: +width };
    },
    getAttribute: () => width,
    setAttribute: (_, v) => {
      width = v;
    },
  };
  g.beginFrame();
  g.rect(el);
  style.attribute(el, "width", 1);
  g.rect(el);
  assert.equal(reads, 1);
  style.attribute(el, "width", 2);
  assert.equal(g.rect(el).width, 2);
  assert.deepEqual(style.snapshot(), { writes: 1, skipped: 1 });
  g.measure((rect) => {
    rect(el);
    rect(el);
    style.attribute(el, "width", 3);
    assert.equal(rect(el).width, 3);
  });
  assert.equal(reads, 4);
});
test("nested failed install rolls scopes back and late disposal stays idempotent", () => {
  const core = initResources().createResourceCore(),
    marks = [];
  assert.throws(() =>
    core.transaction(() => {
      core.scope().own(() => marks.push(1));
      core.transaction(() => core.scope().own(() => marks.push(2)));
      throw Error("mount failed");
    }),
  );
  assert.deepEqual(marks, [2, 1]);
  core.stop();
  core.scope().own(() => marks.push(3));
  core.stop();
  assert.deepEqual(marks, [2, 1, 3]);
  assert.deepEqual(core.snapshot(), { scopes: 0, resources: 0 });
});
test("forty targets are shared across panes when one pane has 80 attachments", () => {
  const node = () => ({ closest: () => null, matches: () => false });
  const children = Array.from({ length: 80 }, node);
  const a = { ...node(), querySelectorAll: () => children },
    b = { ...node(), querySelectorAll: () => [other] },
    other = node(),
    panel = node();
  const root = { querySelectorAll: (k) => (k === "card" ? [a, b] : [panel]) };
  const list = layoutTargets(
    root,
    { disabled: () => false },
    { card: "card", region: "region", control: "controls", skip: "inactive" },
  );
  assert.equal(list.size, 40);
  assert.equal(list.get(other), "composer");
  assert.equal(list.get(panel), "layout");
  assert.ok(!list.has(children[79]));
});
test("overlay rules are restored on reopen and released on removal", () => {
  const rule = (name) => ({
    media: { mediaText: "all" },
    cssRules: [{ selectorText: name }],
  });
  const menu = rule("[data-claude-composer-menu]"),
    settings = rule("[data-shortcut-modal]");
  let sync,
    clean = false,
    owner = null;
  const dispose = bindSurfaceSheets(
    { sheet: { cssRules: [menu, settings] } },
    { querySelector: (s) => (s.includes("composer") ? owner : null) },
    {
      subscribe(f, cb) {
        sync = cb;
        return () => {
          clean = true;
        };
      },
    },
    { MUTATION_ATTR: 2, MUTATION_CHILD: 1 },
  );
  assert.equal(menu.media.mediaText, "not all");
  owner = { isConnected: true, matches: () => true };
  sync();
  assert.equal(menu.media.mediaText, "all");
  owner.isConnected = false;
  owner = null;
  sync();
  assert.equal(menu.media.mediaText, "not all");
  dispose();
  assert.ok(clean);
});

test("layout captures a first rectangle, coalesces shifts and animates only from a valid snapshot", async () => {
  const { default: init } = await import(
    "../../src/features/installContinuity.js"
  );
  let next,
    shift,
    left = 12,
    scheduled = 0;
  const element = {
    isConnected: true,
    matches: () => false,
    closest: () => null,
    contains: () => false,
    getBoundingClientRect() {
      return {
        left,
        top: 5,
        width: 100,
        height: 40,
        right: left + 100,
        bottom: 45,
      };
    },
  };
  const doc = {
    querySelectorAll: (q) => (q.startsWith("nav.csb") ? [element] : []),
  };
  const env = {
    document: doc,
    innerWidth: 900,
    innerHeight: 600,
    performance,
    getComputedStyle: () => ({ transform: "none" }),
  };
  const calls = [];
  const cse = {
    resources: initResources().createResourceCore(),
    motion: { pressure: () => 0 },
    geometry: { rect: (e) => e.getBoundingClientRect() },
    schedulePipeline(read, compute, write) {
      scheduled++;
      next = () => write(read());
      return scheduled;
    },
    cancel() {},
  };
  const studio = {
    blocked: () => false,
    disabled: (k) => k !== "layout",
    subscribe: () => () => {},
    speed: () => 1,
    force: () => 1,
    curve: () => "linear",
  };
  const spatial = {
    onLayoutShift(fn) {
      shift = fn;
      return () => {};
    },
    morphElement(a, b, from, to) {
      calls.push([from.left, to.left]);
    },
  };
  const dispose = init({ MUTATION_CHILD: 1, MUTATION_ATTR: 2 })({
    env,
    cse,
    studio,
    spatial,
    domBus: { subscribe: () => () => {} },
  });
  next();
  assert.deepEqual(calls, []);
  left = 29;
  shift();
  shift();
  shift();
  assert.equal(scheduled, 2);
  next();
  assert.deepEqual(calls, [[12, 29]]);
  left = -300;
  shift();
  next();
  left = 34;
  shift();
  next();
  assert.equal(calls.length, 1);
  dispose();
  assert.equal(cse.resources.snapshot().resources, 0);
});

test("menu portals only invalidate their own CSS group and switch to a surviving owner",()=>{
  const sheet = name=>({media:{mediaText:"not all"},cssRules:[{selectorText:name}]});
  const menu=sheet("data-claude-composer-menu"), settings=sheet("data-shortcut-modal");
  let filter,sync,queries=0,other=null;
  const dispose=bindSurfaceSheets({sheet:{cssRules:[menu,settings]}},{
    querySelector(sel){queries++;return sel.includes("composer")?other:null}
  },{subscribe(f,s){filter=f;sync=s;return ()=>{}},recordClosest(){return null}},
  {MUTATION_ATTR:1,MUTATION_CHILD:2});
  const send=(addedNodes,removedNodes)=>{
    const record={type:"childList",addedNodes,removedNodes};
    if(filter(record)) sync([record]);
  };
  queries=0;
  const first={nodeType:1,isConnected:true,matches:s=>s.includes("composer")};
  send([first],[]);
  assert.equal(menu.media.mediaText,"all");
  assert.equal(queries,0);
  first.isConnected=false;
  other={...first,isConnected:true};
  send([],[first]);
  assert.equal(queries,1);
  assert.equal(menu.media.mediaText,"all");
  const last=other;
  other=null;
  last.isConnected=false;
  send([],[last]);
  assert.equal(menu.media.mediaText,"not all");
  assert.equal(queries,2);
  dispose();
});

test("settings media binds by selector with trailing icon and media rules", () => {
  const settings = {media:{mediaText:"not all"},cssRules:[{selectorText:'body [data-shortcut-modal="settings"]'}]};
  const other = {media:{mediaText:"not all"},cssRules:[{selectorText:".icon"}]};
  const modal = {isConnected:true,matches:()=>true};
  let sync;
  const dispose = bindSurfaceSheets({sheet:{cssRules:[settings,{},other]}},
    {querySelector:()=>modal.isConnected ? modal : null},
    {subscribe(_,fn){sync=fn;return ()=>{}}},{MUTATION_ATTR:2,MUTATION_CHILD:1});
  assert.equal(settings.media.mediaText,"all");
  assert.equal(other.media.mediaText,"not all");
  modal.isConnected=false;
  sync();
  assert.equal(settings.media.mediaText,"not all");
  dispose();
});

test("panel surface sheet activates for plugin panels even though its selector also lists settings modal", () => {
  const panels = {
    media: { mediaText: "not all" },
    cssRules: [{ selectorText: ':where([data-claude-panel-surface],[data-plugin-panel],[data-shortcut-modal="settings"],[role="dialog"])' }],
  };
  const settings = {
    media: { mediaText: "not all" },
    cssRules: [{ selectorText: 'body [data-shortcut-modal="settings"]' }],
  };
  const pluginPage = { nodeType: 1, isConnected: true, matches: (sel) => sel.includes("data-plugin-panel") };
  let filter, sync;
  const dispose = bindSurfaceSheets(
    { sheet: { cssRules: [panels, settings] } },
    { querySelector: () => null },
    { subscribe(f, s) { filter = f; sync = s; return () => {}; }, recordClosest() { return null; } },
    { MUTATION_ATTR: 2, MUTATION_CHILD: 1 },
  );
  assert.equal(panels.media.mediaText, "not all");
  assert.equal(settings.media.mediaText, "not all");
  const record = { type: "childList", addedNodes: [pluginPage], removedNodes: [] };
  assert.equal(filter(record), true);
  sync([record]);
  assert.equal(panels.media.mediaText, "all", "panels-chrome activates when plugin panel opens");
  assert.equal(settings.media.mediaText, "not all", "settings-only sheet stays inactive");
  dispose();
});
