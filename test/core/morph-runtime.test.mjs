import test from "node:test";
import assert from "node:assert/strict";
import initIcons from "../../src/sidebar/icons.js";
import { ICON_CATALOG, listMorphIconIds } from "../../src/engine/morphCatalog.js";
import {
  createThemeMorphController,
  getCanonicalPath,
  getMorphPlan,
  installIconMorph,
  sampleIconPose,
} from "../../src/engine/morphRuntime.js";
import { FALLBACK_THEME_RAYS, themeShapeAt } from "../../src/engine/themeShape.js";

function createTreeElement(type, props, ...children) {
  if (typeof type === "function") return type(props || {});
  return { type, props: props || {}, children: children.flat(Infinity).filter(Boolean) };
}

function createFakeDom(morphId, initialAttrs = {}, buttonAttrs = {}) {
  const spec = ICON_CATALOG[morphId];
  const attrs = new Map([["data-csb-morph", morphId], ...Object.entries(initialAttrs)]);
  const btnAttrs = new Map(Object.entries(buttonAttrs));
  const pathNodes = spec.layers.map((layer, index) => {
    const pAttrs = new Map([
      ["data-csb-morph-layer", String(index)],
      ["d", layer.emptyAtRest ? "" : layer.rest],
    ]);
    return {
      nodeType: 1,
      isConnected: true,
      getAttribute: (key) => pAttrs.get(key) ?? null,
      setAttribute: (key, val) => pAttrs.set(key, String(val)),
      removeAttribute: (key) => pAttrs.delete(key),
    };
  });
  let navNode;
  const button = {
    nodeType: 1,
    isConnected: true,
    disabled: false,
    focusVisible: false,
    getAttribute: (key) => btnAttrs.get(key) ?? null,
    setAttribute: (key, val) => btnAttrs.set(key, String(val)),
    hasAttribute: (key) => btnAttrs.has(key),
    matches: (sel) => {
      if (sel === ":focus-visible") return button.focusVisible;
      if (sel.includes("button")) return true;
      return false;
    },
    closest: (sel) => {
      if (sel.includes("button")) return button;
      if (sel.includes("nav.csb")) return navNode;
      return null;
    },
    contains: (node) => node === button || node === svg || pathNodes.includes(node),
    querySelectorAll: (sel) => (sel.includes("svg[data-csb-morph]") ? [svg] : []),
  };
  const svg = {
    nodeType: 1,
    isConnected: true,
    classList: { contains: () => false },
    getAttribute: (key) => attrs.get(key) ?? null,
    setAttribute: (key, val) => attrs.set(key, String(val)),
    hasAttribute: (key) => attrs.has(key),
    removeAttribute: (key) => attrs.delete(key),
    matches: (sel) => sel.includes("svg[data-csb-morph]"),
    closest: (sel) => {
      if (sel.includes("button")) return button;
      if (sel.includes("nav.csb")) return navNode;
      return null;
    },
    querySelectorAll: (sel) => (sel.includes("path[data-csb-morph-layer]") ? pathNodes : []),
  };
  navNode = {
    nodeType: 1,
    isConnected: true,
    matches: (sel) => sel.includes("nav.csb"),
    closest: (sel) => (sel.includes("nav.csb") ? navNode : null),
    querySelectorAll: (sel) => (sel.includes("svg[data-csb-morph]") ? [svg] : []),
  };
  return { navNode, button, svg, pathNodes };
}

test("every catalog icon matches its rendered sidebar layer count and MarkIcon remains untouched", () => {
  const icons = initIcons({}).createSidebarIcons({ createElement: createTreeElement });

  const mark = icons.MarkIcon({ size: 18, collapsed: false });
  assert.equal(mark.props.className, "csb-mark-svg");
  assert.equal(mark.props["data-csb-morph"], undefined, "MarkIcon must never be morphed");
  assert.equal(mark.children.length, 2);
  assert.equal(mark.children[0].type, "rect");
  assert.equal(mark.children[1].type, "rect");

  const renderedByMorph = new Map([
    ["square-pen", icons.NewChatIcon({ size: 16 })],
    ["blocks", icons.panelGlyph("插件", 17)],
    ["clock-3", icons.panelGlyph("自动化任务", 17)],
    ["search", icons.SearchIcon({ size: 16 })],
    ["folder-plus", icons.glyph("folder-plus", 15, "add-workspace")],
    ["view-options", icons.ViewOptionsIcon({ active: false })],
    ["folder-fold", icons.ProjectFolderIcon({ size: 15, open: false }).children[0]],
    ["chevron-right", icons.ProjectChevron({ open: false }).children[0]],
    ["batch-fold", icons.BatchIcon({ active: false }).children[0]],
    ["ellipsis", icons.MoreIcon({ size: 16 })],
    ["messages-square", icons.RecentIcon({ size: 16 })],
    ["pencil", icons.RenameIcon({ size: 16 })],
    ["copy", icons.CopyIcon({ size: 16 })],
    ["archive", icons.ArchiveIcon({ size: 16 })],
    ["archive-restore", icons.RestoreIcon({ size: 16 })],
    ["git-branch", icons.BranchIcon({ size: 16 })],
    ["trash-2", icons.TrashIcon({ size: 15 })],
    ["plus", icons.PlusIcon({ size: 16 })],
    ["x", icons.CloseIcon({ size: 16 })],
    ["history", icons.glyph("history", 12, "reset")],
    ["pin", icons.PinIcon({ size: 16 })],
    ["density", icons.DensityIcon({ size: 16, density: "normal" })],
    ["grip-vertical", icons.GripIcon({ size: 16 })],
  ]);

  assert.deepEqual([...renderedByMorph.keys()].sort(), listMorphIconIds().sort());
  for (const [morphId, node] of renderedByMorph) {
    assert.equal(node.props["data-csb-morph"], morphId);
    assert.equal(node.props.overflow, "visible");
    assert.equal(
      node.children.length,
      ICON_CATALOG[morphId].layers.length,
      `${morphId} rendered layer count must match catalog`,
    );
  }

  // Static folder subtitle icon stays non-morphing.
  const staticFolder = icons.FolderIcon({ size: 12 });
  assert.equal(staticFolder.props["data-csb-morph"], undefined);
});

test("sampleIconPose produces connected finite intermediate frames for every catalog icon", () => {
  for (const morphId of listMorphIconIds()) {
    const spec = ICON_CATALOG[morphId];
    const targetState =
      spec.kind === "state" ? "active" : spec.kind === "density" ? "comfortable" : "hover";
    const start = sampleIconPose(morphId, "rest", targetState, 0);
    const mid = sampleIconPose(morphId, "rest", targetState, 0.5);
    const end = sampleIconPose(morphId, "rest", targetState, 1);

    assert.equal(start.length, spec.layers.length);
    assert.equal(mid.length, spec.layers.length);
    assert.equal(end.length, spec.layers.length);

    let anyLayerMoved = false;
    for (let idx = 0; idx < spec.layers.length; idx++) {
      const layer = spec.layers[idx];
      assert.ok(!mid[idx].includes("NaN"), `${morphId}[${idx}] mid contains NaN`);
      assert.ok(!end[idx].includes("NaN"), `${morphId}[${idx}] end contains NaN`);
      if (layer.emptyAtRest) {
        assert.equal(start[idx], "", `${morphId}[${idx}] should be empty at rest`);
        assert.ok(end[idx].startsWith("M"), `${morphId}[${idx}] should draw when active`);
      } else {
        assert.ok(start[idx].startsWith("M"));
      }
      if (mid[idx] !== start[idx] && mid[idx] !== end[idx]) anyLayerMoved = true;
    }
    assert.ok(anyLayerMoved, `${morphId} must produce a genuine intermediate morph frame`);
  }

  assert.throws(() => sampleIconPose("unknown-icon", "rest", "hover", 0.5), /Unknown morph icon/);
  assert.equal(getCanonicalPath(""), "");
  assert.ok(getMorphPlan("M0 0L10 10", "M0 10L10 0", 16).items.length === 1);
});

test("installIconMorph animates hover, multi-stage sequence, pivot spin, state toggle, mid-flight reversal and reduced motion", () => {
  const frames = new Map();
  const listeners = new Map();
  const observers = [];
  let serial = 0;
  let clock = 0;
  const rootAttrs = new Map([["data-cs-motion", "on"]]);

  const squarePen = createFakeDom("square-pen");
  const clockIcon = createFakeDom("clock-3");
  const folderIcon = createFakeDom("folder-fold", { "data-open": "no" });
  const ellipsisIcon = createFakeDom("ellipsis", {}, { "aria-expanded": "false" });
  const markSvg = {
    nodeType: 1,
    isConnected: true,
    classList: { contains: (cls) => cls === "csb-mark-svg" },
    getAttribute: (key) => (key === "data-csb-morph" ? "plus" : null),
    setAttribute() {
      throw new Error("MarkIcon must never be mutated");
    },
  };

  const navRoot = {
    nodeType: 1,
    isConnected: true,
    matches: (sel) => sel.includes("nav.csb"),
    querySelectorAll: (sel) =>
      sel.includes("svg[data-csb-morph]")
        ? [squarePen.svg, clockIcon.svg, folderIcon.svg, ellipsisIcon.svg, markSvg]
        : [],
  };

  const doc = {
    visibilityState: "visible",
    body: { nodeType: 1 },
    documentElement: {
      getAttribute: (key) => rootAttrs.get(key) ?? null,
      hasAttribute: (key) => rootAttrs.has(key),
    },
    querySelectorAll: (sel) => (sel.includes("nav.csb") ? [navRoot] : []),
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
    },
    removeEventListener(name, fn) {
      listeners.get(name)?.delete(fn);
    },
  };

  let reduced = false;
  const env = {
    document: doc,
    performance: { now: () => clock },
    requestAnimationFrame(fn) {
      frames.set(++serial, fn);
      return serial;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    matchMedia: (query) => ({ matches: query.includes("reduce") ? reduced : false }),
    MutationObserver: class {
      constructor(cb) {
        this.cb = cb;
        observers.push(this);
      }
      observe() {}
      disconnect() {
        this.disconnected = true;
      }
    },
  };

  const emit = (name, payload) => {
    for (const fn of listeners.get(name) || []) fn(payload);
  };
  const stepFrames = (count, stepMs = 16) => {
    for (let idx = 0; idx < count; idx++) {
      clock += stepMs;
      const batch = [...frames.values()];
      frames.clear();
      for (const fn of batch) fn();
    }
  };

  const dispose = installIconMorph({ env, cssCompute: { motionScale: () => 1 } });
  assert.equal(squarePen.svg.getAttribute("data-csb-morph-live"), "1");
  assert.equal(clockIcon.svg.getAttribute("data-csb-morph-live"), "1");
  assert.ok(env.__CLAUDE_SUITE_THEME_MORPH__);

  // Touch hover is ignored.
  emit("pointerover", { pointerType: "touch", target: squarePen.button });
  assert.equal(frames.size, 0);

  // Hover square-pen -> runs 2-stage anticipation + write stroke -> reverse mid-flight!
  const penRest = squarePen.pathNodes[1].getAttribute("d");
  emit("pointerover", { pointerType: "mouse", target: squarePen.button });
  assert.equal(frames.size, 1);
  stepFrames(12);
  const penMid = squarePen.pathNodes[1].getAttribute("d");
  assert.notEqual(penMid, penRest);
  assert.ok(squarePen.pathNodes[2].getAttribute("d").startsWith("M"), "ink draws during write");

  // Mid-flight exit reverses smoothly and clears ink back to empty at rest.
  emit("pointerout", { pointerType: "mouse", target: squarePen.button, relatedTarget: null });
  stepFrames(90);
  assert.equal(squarePen.pathNodes[1].getAttribute("d"), penRest);
  assert.equal(squarePen.pathNodes[2].getAttribute("d"), "");
  assert.equal(frames.size, 0);

  // Hover clock-3 (pivot mode) -> sweeps and returns cleanly.
  const handRest = clockIcon.pathNodes[1].getAttribute("d");
  emit("pointerover", { pointerType: "mouse", target: clockIcon.button });
  stepFrames(10);
  assert.notEqual(clockIcon.pathNodes[1].getAttribute("d"), handRest);
  emit("pointerout", { pointerType: "mouse", target: clockIcon.button, relatedTarget: null });
  stepFrames(100);
  assert.equal(clockIcon.pathNodes[1].getAttribute("d"), handRest);

  // Focus-visible triggers hover pose; blur returns.
  clockIcon.button.focusVisible = true;
  emit("focusin", { target: clockIcon.button });
  stepFrames(6);
  assert.notEqual(clockIcon.pathNodes[1].getAttribute("d"), handRest);
  emit("focusout", { target: clockIcon.button });
  stepFrames(100);
  assert.equal(clockIcon.pathNodes[1].getAttribute("d"), handRest);

  // Attribute mutation on folder-fold (data-open) & ellipsis (aria-expanded).
  const folderFrontRest = folderIcon.pathNodes[1].getAttribute("d");
  folderIcon.svg.setAttribute("data-open", "yes");
  observers[0].cb([{ type: "attributes", attributeName: "data-open", target: folderIcon.svg }]);
  stepFrames(8);
  assert.notEqual(folderIcon.pathNodes[1].getAttribute("d"), folderFrontRest);
  stepFrames(90);
  const folderFrontOpen = folderIcon.pathNodes[1].getAttribute("d");
  assert.notEqual(folderFrontOpen, folderFrontRest);

  const dotsRest = ellipsisIcon.pathNodes[0].getAttribute("d");
  ellipsisIcon.button.setAttribute("aria-expanded", "true");
  observers[0].cb([{ type: "attributes", attributeName: "aria-expanded", target: ellipsisIcon.button }]);
  stepFrames(8);
  assert.notEqual(ellipsisIcon.pathNodes[0].getAttribute("d"), dotsRest);
  stepFrames(90);

  // Reduced motion snaps instantaneously without scheduling frames.
  reduced = true;
  folderIcon.svg.setAttribute("data-open", "no");
  observers[0].cb([{ type: "attributes", attributeName: "data-open", target: folderIcon.svg }]);
  assert.equal(frames.size, 0);
  assert.equal(folderIcon.pathNodes[1].getAttribute("d"), folderFrontRest);

  // Visibility hidden snaps any active animations cleanly.
  reduced = false;
  folderIcon.svg.setAttribute("data-open", "yes");
  observers[0].cb([{ type: "attributes", attributeName: "data-open", target: folderIcon.svg }]);
  stepFrames(4);
  doc.visibilityState = "hidden";
  emit("visibilitychange", {});
  assert.equal(folderIcon.pathNodes[1].getAttribute("d"), folderFrontOpen);
  doc.visibilityState = "visible";

  // Exercise pointerdown / pointerup recoil, density/pin states, childList attachment, and Motion spring calls.
  const attachAnimStub = (dom) => {
    dom.svg.style = {};
    dom.svg.animate = () => ({
      cancel() {},
      stop() {},
      finished: Promise.resolve(),
    });
  };
  const densityIcon = createFakeDom("density", { "data-density": "compact" });
  const pinIcon = createFakeDom("pin", {}, { "aria-pressed": "false" });
  const trashIcon = createFakeDom("trash-2");
  attachAnimStub(densityIcon);
  attachAnimStub(pinIcon);
  attachAnimStub(trashIcon);

  // Chat flow nodes are fast-skipped; real sidebar nodes attach immediately.
  const chatNode = {
    nodeType: 1,
    closest: (sel) => (sel.includes("data-chat-flow-kind") ? chatNode : null),
    matches: () => false,
  };
  observers[0].cb([
    { type: "childList", addedNodes: [chatNode, densityIcon.navNode, pinIcon.navNode, trashIcon.navNode] },
  ]);
  assert.equal(densityIcon.svg.getAttribute("data-csb-morph-live"), "1");
  assert.equal(pinIcon.svg.getAttribute("data-csb-morph-live"), "1");

  // Density attribute mutation transitions smoothly across compact -> comfortable.
  const densityBefore = densityIcon.pathNodes[0].getAttribute("d");
  densityIcon.svg.setAttribute("data-density", "comfortable");
  observers[0].cb([{ type: "attributes", attributeName: "data-density", target: densityIcon.svg }]);
  stepFrames(20);
  assert.notEqual(densityIcon.pathNodes[0].getAttribute("d"), densityBefore);

  // Pin toggle via aria-pressed + hover + pointerdown/up on pin & trash-2.
  const pinBefore = pinIcon.pathNodes[0].getAttribute("d");
  pinIcon.button.setAttribute("aria-pressed", "true");
  observers[0].cb([{ type: "attributes", attributeName: "aria-pressed", target: pinIcon.button }]);
  stepFrames(12);
  assert.notEqual(pinIcon.pathNodes[0].getAttribute("d"), pinBefore);
  emit("pointerover", { pointerType: "mouse", target: pinIcon.button });
  emit("pointerdown", { button: 0, target: pinIcon.button });
  emit("pointerup", { button: 0, target: pinIcon.button });
  emit("pointerdown", { button: 0, target: trashIcon.button });
  emit("pointerup", { button: 0, target: trashIcon.button });
  // Non-primary mouse button is ignored.
  emit("pointerdown", { button: 2, target: trashIcon.button });

  // Guard invalid prewarmSvg / morphSvg inputs.
  assert.equal(env.__CLAUDE_SUITE_THEME_MORPH__.prewarmSvg(null, {}), false);
  assert.equal(env.__CLAUDE_SUITE_THEME_MORPH__.morphSvg(null, {}), false);

  dispose();
  assert.equal(squarePen.svg.getAttribute("data-csb-morph-live"), null);
  assert.equal(env.__CLAUDE_SUITE_THEME_MORPH__, undefined);
  assert.equal(observers[0].disconnected, true);
});

test("createThemeMorphController polar-morphs sun to moon with radial ray retraction and mid-flight reversal", () => {
  const frames = new Map();
  let serial = 0;
  let clock = 0;
  const env = {
    performance: { now: () => clock },
    requestAnimationFrame(fn) {
      frames.set(++serial, fn);
      return serial;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
  };
  const step = (count, dt = 16) => {
    for (let idx = 0; idx < count; idx++) {
      clock += dt;
      const batch = [...frames.values()];
      frames.clear();
      for (const fn of batch) fn();
    }
  };

  const makeEl = (initial = {}) => {
    const attrs = new Map(Object.entries(initial));
    const styles = new Map();
    return {
      isConnected: true,
      getAttribute: (key) => attrs.get(key) ?? null,
      setAttribute: (key, val) => attrs.set(key, String(val)),
      style: {
        setProperty: (key, val) => styles.set(key, String(val)),
        removeProperty: (key) => styles.delete(key),
        get: (key) => styles.get(key),
      },
    };
  };

  const sunD = themeShapeAt(0);
  const moonD = themeShapeAt(1);
  const bodyEl = makeEl({ d: sunD, "data-cs-shape-t": "0" });
  const rayEls = FALLBACK_THEME_RAYS.map((raw) => makeEl({ d: raw }));
  const svg = {
    ...makeEl(),
    querySelector: (sel) => (sel === ".csb-theme-body" ? bodyEl : null),
    querySelectorAll: (sel) => (sel === ".csb-theme-rays path" ? rayEls : []),
  };

  const ctrl = createThemeMorphController({ env, motionScale: () => 1 });
  assert.equal(
    ctrl.prewarmSvg(svg, {
      sunPath: sunD,
      moonPath: moonD,
      rays: FALLBACK_THEME_RAYS,
      viewBox: "0 0 16 16",
    }),
    true,
  );
  assert.equal(ctrl.isRunning(svg), false, "prewarmSvg prepares plan without starting rAF");
  assert.equal(svg.getAttribute("data-cs-morph-theme-live"), "1");

  ctrl.morphSvg(svg, {
    targetPhase: 1,
    sunPath: sunD,
    moonPath: moonD,
    rays: FALLBACK_THEME_RAYS,
    viewBox: "0 0 16 16",
  });
  assert.equal(ctrl.isRunning(svg), true);
  // Simulate a 120ms ViewTransition snapshot capture stall on the first two frames:
  // phase must NOT jump by >0.05 in a single frame.
  step(1, 120);
  const phaseAfterStall1 = Number(bodyEl.getAttribute("data-cs-shape-t"));
  step(1, 120);
  const phaseAfterStall2 = Number(bodyEl.getAttribute("data-cs-shape-t"));
  assert.ok(phaseAfterStall1 > 0 && phaseAfterStall1 < 0.05, `frame 1 jump guarded (${phaseAfterStall1})`);
  assert.ok(
    phaseAfterStall2 - phaseAfterStall1 < 0.05,
    `frame 2 jump guarded (${phaseAfterStall2 - phaseAfterStall1})`,
  );

  step(8);
  const midBody = bodyEl.getAttribute("d");
  const midRay0 = rayEls[0].getAttribute("d");
  assert.notEqual(midBody, sunD);
  assert.notEqual(midBody, moonD);
  assert.notEqual(midRay0, FALLBACK_THEME_RAYS[0], "sun rays geometrically retract inward");

  // Mid-flight reversal back to sun.
  ctrl.morphSvg(svg, {
    targetPhase: 0,
    sunPath: sunD,
    moonPath: moonD,
    rays: FALLBACK_THEME_RAYS,
    viewBox: "0 0 16 16",
  });
  step(120);
  assert.equal(ctrl.isRunning(svg), false);
  assert.equal(bodyEl.getAttribute("d"), sunD);
  assert.equal(rayEls[0].getAttribute("d"), FALLBACK_THEME_RAYS[0]);
  assert.equal(bodyEl.getAttribute("data-cs-shape-t"), "0");

  // Reduced motion snaps straight to moon.
  ctrl.morphSvg(svg, {
    targetPhase: 1,
    sunPath: sunD,
    moonPath: moonD,
    rays: FALLBACK_THEME_RAYS,
    viewBox: "0 0 16 16",
    reduced: true,
  });
  assert.equal(bodyEl.getAttribute("d"), moonD);
  assert.equal(rayEls[0].style.get("opacity"), "0");

  // Smooth dark -> light bloom: rays emerge well before the tail (phase ~0.55).
  ctrl.morphSvg(svg, {
    targetPhase: 0,
    sunPath: sunD,
    moonPath: moonD,
    rays: FALLBACK_THEME_RAYS,
    viewBox: "0 0 16 16",
  });
  step(14);
  const bloomPhase = Number(bodyEl.getAttribute("data-cs-shape-t"));
  assert.ok(bloomPhase < 0.72 && bloomPhase > 0.1, `dark->light mid phase (${bloomPhase})`);
  assert.ok(
    Number(rayEls[4].style.get("opacity") ?? 1) > 0,
    "diagonal rays begin blooming smoothly as crescent opens",
  );
  ctrl.dispose();
});

test("pointerdown followed by pointercancel or outside pointerup releases pressed scale", () => {
  const { navNode, button, svg } = createFakeDom("plus");
  Object.setPrototypeOf(svg, EventTarget.prototype);
  const animations = [];
  svg.style = { setProperty() {}, removeProperty() {}, getPropertyValue: () => "" };
  svg.animate = (keyframes) => {
    const job = {
      keyframes,
      stopped: false,
      playState: "running",
      cancel() { this.stopped = true; },
      stop() { this.stopped = true; },
      finished: Promise.resolve(),
    };
    animations.push(job);
    return job;
  };
  const listeners = new Map();
  const winListeners = new Map();
  const doc = {
    visibilityState: "visible",
    documentElement: { getAttribute: () => null, hasAttribute: () => false },
    body: navNode,
    querySelectorAll: () => [navNode],
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
  };
  const env = {
    document: doc,
    addEventListener: (type, fn) => winListeners.set(type, fn),
    removeEventListener: (type) => winListeners.delete(type),
    getComputedStyle: () => ({ getPropertyValue: () => "1", scale: "1", transform: "none" }),
    performance: { now: () => 0 },
  };
  const prevWindow = globalThis.window;
  globalThis.window = env;
  const dispose = installIconMorph({ env });
  try {
    listeners.get("pointerdown")({ button: 0, target: button });
    assert.equal(animations.length, 1);
    // Release outside the button: pointerup with unrelated target still restores pressed icon.
    listeners.get("pointerup")({ target: { closest: () => null } });
    assert.equal(animations.length, 2, "outside pointerup restores scale instead of staying stuck");
    // Repeat and cancel via pointercancel.
    listeners.get("pointerdown")({ button: 0, target: button });
    listeners.get("pointercancel")();
    assert.equal(animations.length, 4, "pointercancel restores scale cleanly");
  } finally {
    dispose();
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
  assert.equal(winListeners.has("blur"), false);
});
