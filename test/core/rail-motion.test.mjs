import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bindRailMotion } from "../../src/sidebar/railMotion.js";
import initHistory from "../../src/features/history.js";
import initSoftEdges from "../../src/features/softEdges.js";
import initResources from "../../src/engine/resources.js";
import initDomIndex from "../../src/engine/domIndex.js";
import initSelectors from "../../src/engine/selectors.js";
import initCommon from "../../src/engine/common.js";
import initLazy from "../../src/engine/lazy.js";
import initStyle from "../../src/engine/style.js";
import { bindRailHoverPeek } from "../../src/sidebar/railHover.js";
import { mountTitlebarMark } from "../../src/sidebar/titlebarMark.js";
import initThinking from "../../src/features/thinking.js";
import { CONTRACTS } from "../../src/app/moduleContracts.js";

function makeRailFixture({ platform = "win32", initialWidth = 280 } = {}) {
  const attrs = new Map([["data-rightbar-collapsed", ""]]);
  let colWidth = initialWidth;
  let observerCb = null;
  const animations = [];
  const dispatched = [];

  const createAnim = (el, keyframes, options) => {
    let resolveFinished;
    const finished = new Promise((r) => {
      resolveFinished = r;
    });
    const anim = {
      el,
      keyframes,
      options,
      progress: 0,
      cancelled: false,
      effect: { getComputedTiming: () => ({ progress: anim.progress }) },
      cancel() {
        this.cancelled = true;
      },
      finish() {
        this.progress = 1;
        resolveFinished();
      },
      finished,
    };
    animations.push(anim);
    return anim;
  };

  const center = {
    animate(keyframes, options) {
      return createAnim(center, keyframes, options);
    },
  };
  const col = {
    parentElement: null,
    getBoundingClientRect: () => ({ width: colWidth }),
    animate(keyframes, options) {
      return createAnim(col, keyframes, options);
    },
  };
  const frame = {
    style: { gridTemplateColumns: `${initialWidth}px minmax(0px, 1fr) 0px` },
    hasAttribute: (k) => attrs.has(k),
    getAttribute: (k) => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, String(v)),
    removeAttribute: (k) => attrs.delete(k),
    matches: (sel) =>
      sel.split(",").some((part) => {
        const m = part.trim().match(/^\[([^\]]+)\]$/);
        return m ? attrs.has(m[1]) : false;
      }),
    querySelector: (sel) => (sel.includes("_centerCol") ? center : null),
  };
  col.parentElement = frame;
  const nav = {
    closest: (sel) => (sel.includes("_sidebarCol") ? col : null),
  };
  const env = {
    document: {
      documentElement: {
        getAttribute: (k) => (k === "data-platform" ? platform : null),
      },
    },
    MutationObserver: class {
      constructor(cb) {
        observerCb = cb;
      }
      observe() {}
      disconnect() {}
    },
    Event: globalThis.Event,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent(ev) {
      dispatched.push(ev.type);
    },
  };
  return {
    nav,
    col,
    center,
    frame,
    env,
    animations,
    dispatched,
    setColWidth: (w) => {
      colWidth = w;
    },
    trigger: (records) => observerCb(records),
  };
}

test("bindRailMotion marks frame managed, uses actual 56px rail width on Windows, and notifies on end", async () => {
  const f = makeRailFixture({ platform: "win32", initialWidth: 280 });
  const dispose = bindRailMotion(f.nav, f.env, () => 1);
  assert.equal(f.frame.getAttribute("data-cs-rail-managed"), "1");

  // Host sets inline gridTemplateColumns to 0px on Windows, while panels.css
  // keeps the actual sidebar column at 56px.
  f.frame.style.gridTemplateColumns = "0px minmax(0px, 1fr) minmax(0px, 0px)";
  f.frame.setAttribute("data-sidebar-collapsed", "");
  f.frame.setAttribute("data-animating", "true");
  f.setColWidth(56);
  f.trigger([
    { attributeName: "style" },
    { attributeName: "data-sidebar-collapsed" },
  ]);

  assert.equal(f.frame.getAttribute("data-cs-rail-slide"), "close");
  assert.equal(f.animations.length, 2);
  assert.equal(f.animations[0].keyframes[0].transform, "translate3d(224px, 0, 0)");
  assert.equal(f.animations[0].keyframes[1].transform, "translate3d(0px, 0, 0)");

  f.animations[0].finish();
  await Promise.resolve();
  assert.equal(f.frame.hasAttribute("data-cs-rail-slide"), false);
  assert.deepEqual(f.dispatched, ["cs-rail-slide-end"]);

  dispose();
  assert.equal(f.frame.hasAttribute("data-cs-rail-managed"), false);
});

test("bindRailMotion retargets smoothly on mid-flight reversal without jumping", () => {
  const f = makeRailFixture({ platform: "win32", initialWidth: 280 });
  const dispose = bindRailMotion(f.nav, f.env, () => 1);

  f.frame.setAttribute("data-sidebar-collapsed", "");
  f.frame.setAttribute("data-animating", "true");
  f.setColWidth(56);
  f.trigger([{ attributeName: "data-sidebar-collapsed" }]);
  assert.equal(f.animations[0].keyframes[0].transform, "translate3d(224px, 0, 0)");

  // Reverse halfway through collapse: remaining offset is 0.5 * 224 = 112px,
  // new delta is 56 - 280 = -224px => -224 + 112 = -112px.
  f.animations[0].progress = 0.5;
  f.frame.removeAttribute("data-sidebar-collapsed");
  f.setColWidth(280);
  f.trigger([{ attributeName: "data-sidebar-collapsed" }]);

  assert.equal(f.animations[0].cancelled, true);
  assert.equal(f.frame.getAttribute("data-cs-rail-slide"), "open");
  assert.equal(f.animations[2].keyframes[0].transform, "translate3d(-112px, 0, 0)");
  dispose();
});

test("bindRailMotion reports the end when a slide is interrupted and not replaced", () => {
  const f = makeRailFixture({ platform: "win32", initialWidth: 280 });
  const dispose = bindRailMotion(f.nav, f.env, () => 1);

  f.frame.setAttribute("data-sidebar-collapsed", "");
  f.frame.setAttribute("data-animating", "true");
  f.setColWidth(56);
  f.trigger([{ attributeName: "data-sidebar-collapsed" }]);
  assert.equal(f.frame.getAttribute("data-cs-rail-slide"), "close");

  // The user starts dragging the sidebar while the slide is still running:
  // the animation is cancelled and no new animation replaces it.
  f.frame.setAttribute("data-dragging", "");
  f.trigger([{ attributeName: "data-dragging" }]);
  assert.equal(f.frame.hasAttribute("data-cs-rail-slide"), false);
  assert.deepEqual(f.dispatched, ["cs-rail-slide-end"]);

  // Once the drag ends the blocked consumers are woken again.
  f.frame.removeAttribute("data-dragging");
  f.trigger([{ attributeName: "data-dragging" }]);
  assert.deepEqual(f.dispatched, ["cs-rail-slide-end", "cs-rail-slide-end"]);
  dispose();
});

test("historyLayout preserves content-visibility:auto on width change during rail slide", () => {
  const doc = new EventTarget();
  doc.hidden = false;
  doc.visibilityState = "visible";
  doc.documentElement = {};
  doc.body = {};
  doc.head = { append() {} };
  doc.createElement = () => ({ remove() {} });

  const frameAttrs = new Set();
  const frame = { hasAttribute: (name) => frameAttrs.has(name) };
  const resizeObservers = [];
  const measuredAttrs = new Map([["data-cse-history-measured", "1"]]);
  const measuredTurn = {
    isConnected: true,
    isContentEditable: false,
    style: {
      val: "120px",
      getPropertyValue: () => "120px",
      getPropertyPriority: () => "",
      setProperty() {},
      removeProperty() {
        measuredAttrs.set("removed", "1");
      },
    },
    getAttribute: (k) => measuredAttrs.get(k) ?? null,
    hasAttribute: (k) => measuredAttrs.has(k),
    setAttribute: (k, v) => measuredAttrs.set(k, String(v)),
    removeAttribute: (k) => measuredAttrs.delete(k),
    matches: () => true,
    closest: () => scroller,
    querySelector: () => null,
    parentElement: { matches: () => true },
  };
  const scroller = {
    isConnected: true,
    contains: () => true,
    matches: () => true,
    closest: (sel) => {
      if (!sel.includes("_frame")) return null;
      if (sel.includes("data-cs-rail-slide") && frameAttrs.has("data-cs-rail-slide")) return frame;
      if (sel.includes("data-animating") && frameAttrs.has("data-animating")) return frame;
      if (sel.includes("data-dragging") && frameAttrs.has("data-dragging")) return frame;
      return null;
    },
    querySelector: () => null,
    querySelectorAll: (sel) =>
      sel === "[data-chat-flow]"
        ? [
            {
              closest: () => null,
              querySelectorAll: () => Array(8).fill(measuredTurn),
            },
          ]
        : [],
  };
  doc.querySelectorAll = (sel) => (sel.includes("data-conversation-scroll") ? [scroller] : []);

  const env = Object.assign(new EventTarget(), {
    document: doc,
    performance: { now: () => 0 },
    CSS: { supports: () => true },
    getComputedStyle: () => ({
      contentVisibility: "visible",
      contain: "none",
      writingMode: "horizontal-tb",
      display: "block",
    }),
    ResizeObserver: class {
      constructor(cb) {
        this.cb = cb;
        resizeObservers.push(this);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  });

  const queue = [];
  let invalidated = 0;
  const cse = {
    enabled: () => true,
    resources: initResources().createResourceCore(),
    guard: { boundary: () => ({ run: (fn) => fn() }) },
    countLayout: (name) => {
      if (name === "layoutInvalidated") invalidated++;
    },
    schedule(fn) {
      queue.push(fn);
      return queue.length;
    },
    cancel() {},
  };

  const dispose = initHistory(
    { MUTATION_ATTR: 2, MUTATION_CHILD: 1 },
    initSelectors(initCommon()),
    { drainObserverRecords() {} },
    initDomIndex(),
  ).installHistoryLayout(env, cse, () => () => {}, () => ({ historyLayout: true }));

  while (queue.length) queue.shift()();
  const widthObserver = resizeObservers[resizeObservers.length - 1];
  assert.ok(widthObserver, "width ResizeObserver attached");

  // Initial width measurement
  widthObserver.cb([{ contentRect: { width: 1160 } }]);
  queue.length = 0;

  // Sidebar collapses while the rail slide is active. AppFrame also sets
  // data-animating; because the suite replaces its grid transition with WAAPI,
  // that flag lingers until AppFrame's 600 ms fallback timer.
  frameAttrs.add("data-cs-rail-managed");
  frameAttrs.add("data-animating");
  frameAttrs.add("data-cs-rail-slide");
  widthObserver.cb([{ contentRect: { width: 1384 } }]);
  assert.equal(invalidated, 0);
  assert.equal(queue.length, 0);

  // The suite's slide ends and removes its own attribute first; the host flag
  // is still set. Parked work must resume now instead of waiting forever.
  frameAttrs.delete("data-cs-rail-slide");
  env.dispatchEvent(new Event("cs-rail-slide-end"));
  assert.equal(invalidated, 0);
  assert.ok(queue.length >= 1, "parked work resumes while data-animating lingers");

  dispose();
});

test("softEdges defers scans during data-cs-rail-slide and resumes on cs-rail-slide-end", () => {
  let isSliding = true;
  let scans = 0;
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    visibilityState: "visible",
    querySelector: (sel) => (sel === "[data-cs-rail-slide]" && isSliding ? {} : null),
    querySelectorAll: () => {
      scans++;
      return [];
    },
  });
  const env = Object.assign(new EventTarget(), {
    document: doc,
    getComputedStyle: () => ({}),
  });
  const dispose = initSoftEdges({ MUTATION_CHILD: 1, MUTATION_ATTR: 2 })({
    env,
    domBus: { subscribe: () => () => {} },
    cse: {},
  });
  assert.equal(scans, 0, "scan deferred while rail slide active");
  isSliding = false;
  env.dispatchEvent(new Event("cs-rail-slide-end"));
  assert.equal(scans, 1, "scan runs once rail slide finishes");
  dispose();
});

test("sidebar.css suppresses grid-template-columns transition while managed and avoids box-shadow on columns", () => {
  const css = fs.readFileSync(
    new URL("../../src/css/sidebar.css", import.meta.url),
    "utf8",
  );
  assert.match(css, /\[data-cs-rail-managed\][^{]*\{transition:none!important\}/);
  assert.match(css, /\[data-cs-rail-slide\]\s*>\s*\[data-cs-rail-column="center"\][^}]*will-change:transform/);
  assert.doesNotMatch(css, /box-shadow:\s*420px/);
  assert.doesNotMatch(css, /box-shadow:\s*-400px/);
});

test("no CSS file hardcodes brittle 6-char host CSS-module hash prefixes", () => {
  const cssDir = new URL("../../src/css/", import.meta.url);
  const hashRe = /(?:\._?[A-Za-z0-9]{6}_[A-Za-z]+|class\*="[^"]*[A-Za-z0-9]{6}_[A-Za-z]+)/g;
  const hits = [];
  for (const name of fs.readdirSync(cssDir)) {
    if (!name.endsWith(".css")) continue;
    const text = fs.readFileSync(new URL(name, cssDir), "utf8");
    const found = text.match(hashRe);
    if (found) hits.push(`${name}: ${[...new Set(found)].join(", ")}`);
  }
  assert.deepEqual(hits, []);
});

test("thinking contract keeps releaseOnMissing false so corner-dots survives non-conversation boot", () => {
  // Imported from a leaf module instead of sliced out of the entry source, so
  // renaming a key or reordering the object cannot silently skip the assertion.
  assert.equal(CONTRACTS.thinking.releaseOnMissing, false);
  assert.ok(CONTRACTS.thinking.anchors.length > 0);
});

test("initLazy rejects protocol-relative and cross-origin URLs and sets no-referrer", async () => {
  const appended = [];
  const env = {
    location: { href: "http://127.0.0.1:3000/app" },
    HTMLScriptElement: function () {},
    document: {
      createElement: () => ({ remove() {} }),
      head: {
        appendChild(el) {
          appended.push(el);
          env.__CLAUDE_SUITE_LAZY__ = { ok: true };
          el.onload?.();
        },
      },
    },
    setTimeout: () => 1,
    clearTimeout() {},
  };
  const loader = initLazy(
    env,
    {
      route: "//evil.example/payload.js",
      stableRoute: "https://evil.example/payload.js",
      file: "client-lazy.js",
    },
    "http://127.0.0.1:3000/plugin/client.js",
  );
  const res = await loader.ensure();
  assert.deepEqual(res, { ok: true });
  assert.equal(appended.length, 1);
  assert.equal(appended[0].src, "http://127.0.0.1:3000/plugin/client-lazy.js");
  assert.equal(appended[0].referrerPolicy, "no-referrer");
  assert.equal(typeof loader.dispose, "function");
  loader.dispose();
});

test("softEdges skips SVG primitives and offscreen sidebar rows without getComputedStyle", () => {
  let styleReads = 0;
  const svg = {
    nodeType: 1,
    tagName: "PATH",
    namespaceURI: "http://www.w3.org/2000/svg",
    hasAttribute: () => false,
    closest: () => null,
  };
  const offscreen = {
    nodeType: 1,
    tagName: "DIV",
    hasAttribute: () => false,
    closest: (sel) => (sel === "[data-csb-offscreen]" ? {} : null),
  };
  const root = {
    nodeType: 1,
    tagName: "NAV",
    isConnected: true,
    matches: () => false,
    hasAttribute: () => false,
    querySelectorAll: () => [svg, offscreen],
  };
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    visibilityState: "visible",
    querySelector: () => null,
    querySelectorAll: () => [root],
  });
  const env = Object.assign(new EventTarget(), {
    document: doc,
    getComputedStyle: () => {
      styleReads++;
      return {};
    },
  });
  const dispose = initSoftEdges({ MUTATION_CHILD: 1, MUTATION_ATTR: 2 })({
    env,
    domBus: { subscribe: () => () => {} },
    cse: {},
  });
  assert.equal(styleReads, 0);
  dispose();
});

test("style core treats rail-slide and soft-edge attributes as non-geometric", () => {
  let invalidated = 0;
  const style = initStyle().createStyleCore(() => true, () => invalidated++);
  const attrs = new Map();
  const el = {
    getAttribute: (k) => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, String(v)),
    hasAttribute: (k) => attrs.has(k),
    removeAttribute: (k) => attrs.delete(k),
  };
  style.attribute(el, "data-cs-rail-slide", "close");
  style.attribute(el, "data-claude-soft", "control");
  style.removeAttribute(el, "data-cs-rail-slide");
  assert.equal(invalidated, 0);
});

test("bindRailHoverPeek opens on dwell, stays open across popover, and closes on leave", () => {
  const timers = new Map();
  let seq = 0;
  const nav = new EventTarget();
  nav.contains = () => false;
  const popover = new EventTarget();
  popover.contains = (t) => t === popover;
  let open = false;
  const env = {
    document: { documentElement: { getAttribute: () => null } },
    setTimeout(fn) {
      timers.set(++seq, fn);
      return seq;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  };
  const dispose = bindRailHoverPeek({
    nav,
    env,
    active: true,
    isOpen: () => open,
    onOpen: () => {
      open = true;
    },
    onClose: () => {
      open = false;
    },
    getPopover: () => (open ? popover : null),
  });
  nav.dispatchEvent(new Event("pointerenter"));
  assert.equal(open, false, "waits for intentional dwell");
  for (const [id, fn] of [...timers]) {
    timers.delete(id);
    fn();
  }
  assert.equal(open, true, "opens after dwell");
  nav.dispatchEvent(Object.assign(new Event("pointerleave"), { relatedTarget: popover }));
  assert.equal(timers.size, 0, "stays open when moving to popover");
  popover.dispatchEvent(new Event("pointerleave"));
  for (const [id, fn] of [...timers]) {
    timers.delete(id);
    fn();
  }
  assert.equal(open, false, "closes after leaving popover");
  dispose();
});

test("mountTitlebarMark mounts directly under document.body and cleans up", () => {
  const appended = [];
  let removed = false;
  const makeNode = () => ({
    style: {},
    attrs: new Map(),
    setAttribute(k, v) {
      this.attrs.set(k, v);
    },
    appendChild() {},
    remove() {
      removed = true;
    },
  });
  const doc = {
    body: {
      appendChild(n) {
        appended.push(n);
      },
    },
    createElement: makeNode,
    createElementNS: makeNode,
  };
  const dispose = mountTitlebarMark(doc, { path: "M0 0", viewBox: "0 0 24 24" });
  assert.equal(appended.length, 1);
  assert.equal(appended[0].className, "csb-titlebar-mark");
  dispose();
  assert.equal(removed, true);
});

test("thinking corner-dots renders valid ellipse coordinates when studio force !== 1", () => {
  const mkNode = (tag) => {
    const attrs = new Map();
    const node = {
      tagName: tag.toUpperCase(),
      className: "",
      children: [],
      parentElement: null,
      isConnected: true,
      style: {},
      setAttribute(k, v) {
        attrs.set(k, String(v));
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      hasAttribute(k) {
        return attrs.has(k);
      },
      removeAttribute(k) {
        attrs.delete(k);
      },
      appendChild(c) {
        c.parentElement = node;
        node.children.push(c);
        return c;
      },
      remove() {
        node.isConnected = false;
      },
      matches(sel) {
        if (sel.includes("_runningContent")) return node.className.includes("_runningContent");
        if (sel.includes("_runningIcon")) return node.className.includes("_runningIcon");
        if (sel === "[data-chat-running]") return attrs.has("data-chat-running");
        return false;
      },
      closest: () => null,
      querySelector(sel) {
        for (const c of node.children) {
          if (c.matches(sel)) return c;
          const hit = c.querySelector?.(sel);
          if (hit) return hit;
        }
        return null;
      },
    };
    return node;
  };
  const running = mkNode("div");
  running.setAttribute("data-chat-running", "true");
  const seat = mkNode("div");
  seat.className = "x_runningContent";
  const icon = mkNode("span");
  icon.className = "x_runningIcon";
  icon.setAttribute("aria-hidden", "true");
  seat.appendChild(icon);
  running.appendChild(seat);

  const doc = {
    visibilityState: "visible",
    documentElement: mkNode("html"),
    createElement: mkNode,
    createElementNS: (_, t) => mkNode(t),
    querySelector: () => running,
    querySelectorAll: () => [running],
  };
  const env = {
    document: doc,
    performance: { now: () => 0 },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
  };
  const studio = {
    force: () => 0.55,
    speed: () => 1,
    blocked: () => false,
    disabled: () => false,
    subscribe: () => () => {},
  };
  const dispose = initThinking()({ env, studio });
  const span = seat.children.find((c) => c.className === "cs-thinking");
  assert.ok(span, "cs-thinking mounted");
  const ellipses = span.children[0].children;
  assert.equal(ellipses.length, 4);
  for (const d of ellipses.slice(0, 3)) {
    assert.ok(Number(dotValue(d,"rx")) > 0, "dot rx must be > 0");
    assert.ok(Number(dotValue(d,"cx")) > 0, "dot cx must be > 0");
  }
  assert.equal(Number(dotValue(ellipses[3],"rx")), 0, "4th dot hidden outside code");
  dispose();
});





test("right dock moves the center by half the track and retargets on reversal", async () => {
  const f = makeRailFixture();
  const query = f.frame.querySelector;
  const dock = { getBoundingClientRect: () => ({width: 576}) };
  f.frame.querySelector = sel => sel.includes("rightbar-col") ? dock : query(sel);
  f.env.CustomEvent = CustomEvent;
  const dispose = bindRailMotion(f.nav, f.env, () => 1);
  f.frame.setAttribute("data-animating","true");
  f.frame.removeAttribute("data-rightbar-collapsed");
  const toggle = () => f.trigger([{attributeName:"data-rightbar-collapsed"}]);
  toggle();
  assert.equal(f.animations.length,1);
  assert.equal(f.animations[0].el,f.center);
  assert.equal(f.animations[0].keyframes[0].transform,"translate3d(288px, 0, 0)");
  f.animations[0].progress = .5;
  f.frame.setAttribute("data-rightbar-collapsed","");
  toggle();
  assert.equal(f.animations[1].keyframes[0].transform,"translate3d(-144px, 0, 0)");
  f.animations[0].finish();
  await Promise.resolve();
  assert.equal(f.frame.getAttribute("data-cs-rail-slide"),"right-close");
  f.animations[1].finish();
  await Promise.resolve();
  assert.deepEqual(f.dispatched,["cs-rail-slide-start","cs-rail-slide-start","cs-rail-slide-end"]);
  dispose();
});

test("disabled motion and instant rightbar never launch column animations", () => {
  for (const rate of [0,1]) {
    const f=makeRailFixture();
    const dispose=bindRailMotion(f.nav,f.env,()=>rate);
    f.frame.setAttribute("data-animating","true");
    f.setColWidth(56);
    if(rate) f.frame.setAttribute("data-rightbar-instant","");
    f.trigger([{attributeName:"data-rightbar-collapsed"}]);
    assert.equal(f.animations.length,0);
    dispose();
  }
});

test("renamed host classes retain rail motion via shell anchors; cleanup restores host",()=>{
  const f=makeRailFixture({});
  f.nav.closest=()=>null;
  f.nav.parentElement=f.col;
  f.col.nextElementSibling=f.center;
  f.center.nextElementSibling={hasAttribute:key=>key==="data-rightbar-col"};
  f.frame.querySelector=sel=>sel.includes("data-shell-bottom")?{}:null;
  for(const el of [f.center,f.col]){
    el.setAttribute=(key,val)=>el[key]=val;
    el.removeAttribute=key=>delete el[key];
  }
  const off=bindRailMotion(f.nav,f.env,()=>1);
  assert.equal(f.col["data-cs-rail-column"],"sidebar");
  assert.equal(f.center["data-cs-rail-column"],"center");
  f.frame.setAttribute("data-sidebar-collapsed","");
  f.frame.setAttribute("data-animating","true");
  f.setColWidth(56);
  f.trigger([{attributeName:"data-sidebar-collapsed"}]);
  assert.ok(f.animations.length);
  off();
  assert.equal(f.col["data-cs-rail-column"],undefined);
  assert.equal(f.frame.hasAttribute("data-cs-rail-managed"),false);
  f.center.nextElementSibling=null;
  assert.equal(bindRailMotion(f.nav,f.env,()=>1),undefined);
});

test("softEdges skips browser-parked turns and scans exactly once on return",()=>{
  const doc=Object.assign(new EventTarget(),{hidden:false,visibilityState:"visible",querySelector:()=>null,querySelectorAll:()=>[]});
  let hits=0,invalidate;
  const turn={isConnected:true,hasAttribute:name=>name==="data-cse-history-measured",
    closest:()=>turn,querySelectorAll(){hits++;return []}};
  const env=Object.assign(new EventTarget(),{document:doc,getComputedStyle:()=>({})});
  const dispose=initSoftEdges({MUTATION_CHILD:1,MUTATION_ATTR:2})({
    env,cse:{},domBus:{subscribe(_,cb){invalidate=cb;return ()=>{}}}
  });
  const toggle=skipped=>{
    const event=new Event("contentvisibilityautostatechange");
    Object.defineProperties(event,{target:{value:turn},skipped:{value:skipped}});
    doc.dispatchEvent(event);
  };
  toggle(true);
  invalidate([{type:"attributes",target:turn}]);
  assert.equal(hits,0);
  toggle(false);toggle(false);
  assert.equal(hits,1);
  dispose();
  toggle(false);assert.equal(hits,1);
});

function dotValue(dot, axis) {
  const matrix = dot.getAttribute("transform").slice(7,-1).split(" ");
  assert.equal(matrix.length,6);
  assert.equal(dot.getAttribute("rx"),"1");
  return matrix[axis==="cx" ? 4 : 0];
}
