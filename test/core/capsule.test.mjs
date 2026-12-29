import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { capsuleRef, installSwitchDrag, springCapsule } from "../../src/features/capsule.js";
import initIcons from "../../src/sidebar/icons.js";

function thumb({ duration = 300 } = {}) {
  const pulses = [];
  const node = {
    classList: { contains: (name) => name === "csb-usage-thumb" },
    ownerDocument: { defaultView: { getComputedStyle: () => ({ scale: "1.05 .95", transitionDuration: "0.3s" }) } },
    getAnimations: () => [{ transitionProperty: "translate", effect: { pseudoElement: null, getTiming: () => ({ duration }) } }],
    animate: (frames, options) => {
      const pulse = { frames, options, playState: "running", cancelled: false, cancel() { this.cancelled = true; this.playState = "idle"; } };
      pulses.push(pulse);
      return pulse;
    },
  };
  const fire = (type = "transitionrun", extra = {}) =>
    springCapsule({ type, propertyName: "translate", pseudoElement: "", target: node, currentTarget: node, ...extra });
  return { node, pulses, fire };
}

test("capsule pulse follows the slide and picks up the current shape on reversal", () => {
  const { pulses, fire } = thumb();
  fire();
  fire();
  assert.equal(pulses[0].cancelled, true);
  assert.equal(pulses[1].frames[0].scale, "1.05 .95");
  assert.equal(pulses[1].options.duration, 300);
  fire("transitioncancel");
  assert.equal(pulses[1].cancelled, true);
  assert.equal(pulses.length, 2);
  pulses[1].onfinish();
});

test("capsule ignores unrelated transitions and zero-length slides", () => {
  const { pulses, fire } = thumb();
  fire("transitionrun", { propertyName: "opacity" });
  fire("transitionrun", { target: {} });
  fire("transitionrun", { pseudoElement: "::after" });
  assert.equal(pulses.length, 0);
  const still = thumb({ duration: 0 });
  still.fire();
  assert.equal(still.pulses.length, 0);
});

test("capsule ref aligns to the selection, glides between items and cleans up", () => {
  const props = new Map(), events = [];
  let resize, disconnected = 0, glide = false;
  const items = [0, 60].map((left) => ({ offsetLeft: left, offsetTop: 2, offsetWidth: 56, offsetHeight: 24 }));
  let selected = items[0];
  const track = {
    children: items, dataset: {},
    querySelector: () => selected,
    addEventListener: (name) => events.push("add " + name),
    removeEventListener: (name) => events.push("remove " + name),
    toggleAttribute: (_, on) => { glide = on; },
    style: { getPropertyValue: (name) => props.get(name) ?? "", setProperty: (name, value) => props.set(name, value) },
    ownerDocument: { defaultView: { ResizeObserver: class {
      constructor(fn) { resize = fn; }
      observe() {}
      disconnect() { disconnected += 1; }
    } } },
  };
  const ref = capsuleRef();
  ref(track);
  assert.equal(props.get("--cap-x"), "0px");
  assert.equal(glide, false);
  resize();
  ref(null);
  selected = items[1];
  ref(track);
  assert.equal(props.get("--cap-x"), "60px");
  assert.equal(glide, true);
  selected.offsetWidth = 0;
  resize();
  assert.equal(track.dataset.capsule, undefined);
  ref(null);
  assert.ok(disconnected >= 2);
  assert.deepEqual(events.slice(0, 2), ["add transitionrun", "remove transitionrun"]);
});

test("capsule ref supports tactile pointer drag to drop onto another option and cancels on Escape", () => {
  const props = new Map();
  const trackAttrs = new Map();
  const winListeners = new Map();
  const trackListeners = new Map();
  const clicked = [];
  const focused = [];
  const timers = [];
  let selectedIdx = 0;

  const win = {
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    addEventListener(type, fn) {
      let list = winListeners.get(type);
      if (!list) winListeners.set(type, (list = new Set()));
      list.add(fn);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn);
    },
    setTimeout(fn) {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout() {},
  };

  const track = {
    isConnected: true,
    offsetWidth: 244,
    offsetHeight: 32,
    dataset: {},
    children: [],
    style: {
      getPropertyValue: (name) => props.get(name) ?? "",
      setProperty: (name, value) => props.set(name, value),
    },
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 244, height: 32 }),
    querySelector: (sel) => (sel === ".is-on" ? track.children[selectedIdx] : null),
    setAttribute: (name, val) => trackAttrs.set(name, String(val)),
    removeAttribute: (name) => trackAttrs.delete(name),
    hasAttribute: (name) => trackAttrs.has(name),
    toggleAttribute: (name, on) => {
      if (on) trackAttrs.set(name, "");
      else trackAttrs.delete(name);
    },
    setPointerCapture() {},
    hasPointerCapture: () => true,
    releasePointerCapture() {},
    addEventListener(type, fn) {
      let list = trackListeners.get(type);
      if (!list) trackListeners.set(type, (list = new Set()));
      list.add(fn);
    },
    removeEventListener(type, fn) {
      trackListeners.get(type)?.delete(fn);
    },
    ownerDocument: { defaultView: win },
  };

  const makeItem = (idx, left) => {
    const attrs = new Map();
    const el = {
      parentElement: track,
      disabled: false,
      offsetLeft: left,
      offsetTop: 2,
      offsetWidth: 58,
      offsetHeight: 28,
      matches: (sel) => sel.includes(".csp-pill"),
      closest: (sel) => (sel.includes(".csp-pill") ? el : null),
      setAttribute: (name, val) => attrs.set(name, String(val)),
      removeAttribute: (name) => attrs.delete(name),
      hasAttribute: (name) => attrs.has(name),
      click() {
        clicked.push(idx);
        selectedIdx = idx;
      },
      focus() {
        focused.push(idx);
      },
    };
    return el;
  };
  track.children = [makeItem(0, 2), makeItem(1, 62), makeItem(2, 122), makeItem(3, 182)];

  const emitTrack = (type, event) => {
    for (const fn of [...(trackListeners.get(type) || [])]) fn(event);
  };
  const emitWin = (type, event) => {
    for (const fn of [...(winListeners.get(type) || [])]) fn(event);
  };

  let pending, requests = 0;
  const ref = capsuleRef({
    requestAnimationFrame(fn) { pending=fn; return ++requests; },
    cancelAnimationFrame() { pending=null; },
  });
  ref(track);
  assert.equal(props.get("--cap-x"), "2px");

  // Drag from active item 0 over to item 2 and drop.
  emitTrack("pointerdown", { button: 0, isPrimary: true, pointerId: 1, clientX: 130, clientY: 64, target: track.children[0] });
  emitWin("pointermove", { pointerId: 1, clientX: 132, clientY: 64, preventDefault() {} });
  assert.equal(trackAttrs.has("data-cap-drag"), false, "below 4px threshold stays click-only");
  for (let x=140;x<250;x++) emitWin("pointermove",{pointerId:1,clientX:x,clientY:64});
  emitWin("pointermove", { pointerId: 1, clientX: 250, clientY: 64, preventDefault() {} });
  assert.equal(trackAttrs.get("data-cap-drag"), "1");
  assert.equal(track.children[2].hasAttribute("data-cap-target"), true);
  assert.equal(requests,1);
  assert.equal(props.get("--cap-x"), "2px");
  pending();
  assert.equal(props.get("--cap-x"), "122px");
  emitWin("pointerup", { pointerId: 1 });
  assert.equal(trackAttrs.has("data-cap-drag"), false);
  assert.equal(trackAttrs.has("data-glide"), true);
  assert.deepEqual(clicked, [2]);
  assert.deepEqual(focused, [2]);
  assert.equal(track.dataset.capsule, "2");

  // Stray post-drag native click is suppressed until the next tick.
  let blocked = false;
  emitTrack("click", { preventDefault() { blocked = true; }, stopPropagation() {} });
  assert.equal(blocked, true);
  while (timers.length) timers.shift()();

  // Escape mid-drag cancels and snaps back to item 2 without clicking item 0.
  emitTrack("pointerdown", { button: 0, isPrimary: true, pointerId: 2, clientX: 250, clientY: 64, target: track.children[2] });
  emitWin("pointermove", { pointerId: 2, clientX: 130, clientY: 64, preventDefault() {} });
  assert.equal(track.children[0].hasAttribute("data-cap-target"), true);
  emitWin("keydown", { key: "Escape", preventDefault() {}, stopPropagation() {} });
  assert.equal(trackAttrs.has("data-cap-drag"), false);
  assert.equal(props.get("--cap-x"), "122px");
  assert.deepEqual(clicked, [2]);
  assert.equal(pending,null);
  ref(null);
});

test("installSwitchDrag supports iOS press stretch, drag-to-toggle, cancel on return/Escape, RTL and cleanup", () => {
  const docListeners = new Map();
  const winListeners = new Map();
  const timers = [];
  let dir = "ltr";

  const makeBus = (store) => ({
    addEventListener(type, fn) {
      let list = store.get(type);
      if (!list) store.set(type, (list = new Set()));
      list.add(fn);
    },
    removeEventListener(type, fn) {
      store.get(type)?.delete(fn);
    },
  });
  const emit = (store, type, event) => {
    for (const fn of [...(store.get(type) || [])]) fn(event);
  };

  const doc = makeBus(docListeners);
  const win = {
    document: doc,
    ...makeBus(winListeners),
    getComputedStyle: () => ({ direction: dir }),
    setTimeout(fn) {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout() {},
  };

  const makeSwitch = (checked = false, disabled = false) => {
    const attrs = new Map([["aria-checked", checked ? "true" : "false"]]);
    const props = new Map();
    const listeners = new Map();
    let clicks = 0;
    const el = {
      disabled,
      ...makeBus(listeners),
      closest: (sel) => (sel.includes('role="switch"') ? el : null),
      getBoundingClientRect: () => ({ left: 10, top: 10, width: 38, height: 22 }),
      getAttribute: (name) => attrs.get(name) ?? null,
      setAttribute: (name, val) => attrs.set(name, String(val)),
      removeAttribute: (name) => attrs.delete(name),
      hasAttribute: (name) => attrs.has(name),
      setPointerCapture() {},
      hasPointerCapture: () => true,
      releasePointerCapture() {},
      style: {
        setProperty: (name, val) => props.set(name, val),
        removeProperty: (name) => props.delete(name),
      },
      click() {
        clicks += 1;
        attrs.set("aria-checked", attrs.get("aria-checked") === "true" ? "false" : "true");
      },
      get clicks() { return clicks; },
      props,
      attrs,
      listeners,
    };
    return el;
  };

  const dispose = installSwitchDrag({ env: win });
  const sw = makeSwitch(false);

  // Drag right past midpoint toggles ON and suppresses stray click.
  emit(docListeners, "pointerdown", { button: 0, isPrimary: true, pointerId: 1, clientX: 20, clientY: 20, target: sw });
  assert.equal(sw.getAttribute("data-sw-press"), "1");
  emit(winListeners, "pointermove", { pointerId: 1, clientX: 30, clientY: 20, preventDefault() {} });
  assert.equal(sw.getAttribute("data-sw-drag"), "1");
  assert.equal(sw.getAttribute("data-sw-preview"), "true");
  assert.equal(sw.props.get("--sw-x"), "10px");
  emit(winListeners, "pointerup", { pointerId: 1 });
  assert.equal(sw.clicks, 1);
  assert.equal(sw.getAttribute("aria-checked"), "true");
  assert.equal(sw.hasAttribute("data-sw-drag"), false);
  assert.equal(sw.props.has("--sw-x"), false);

  let strayBlocked = false;
  emit(sw.listeners, "click", { preventDefault() { strayBlocked = true; }, stopPropagation() {} });
  assert.equal(strayBlocked, true);
  let secondClickBlocked = false;
  emit(sw.listeners, "click", { preventDefault() { secondClickBlocked = true; }, stopPropagation() {} });
  assert.equal(secondClickBlocked, false, "suppressor clears immediately after swallowing the one stray click");
  while (timers.length) timers.shift()();

  // Drag left then return back to ON side without crossing midpoint -> no toggle.
  emit(docListeners, "pointerdown", { button: 0, isPrimary: true, pointerId: 2, clientX: 40, clientY: 20, target: sw });
  emit(winListeners, "pointermove", { pointerId: 2, clientX: 25, clientY: 20, preventDefault() {} });
  assert.equal(sw.getAttribute("data-sw-preview"), "false");
  emit(winListeners, "pointermove", { pointerId: 2, clientX: 38, clientY: 20, preventDefault() {} });
  assert.equal(sw.getAttribute("data-sw-preview"), "true");
  emit(winListeners, "pointerup", { pointerId: 2 });
  assert.equal(sw.clicks, 1);
  while (timers.length) timers.shift()();

  // Escape mid-drag cancels cleanly.
  emit(docListeners, "pointerdown", { button: 0, isPrimary: true, pointerId: 3, clientX: 40, clientY: 20, target: sw });
  emit(winListeners, "pointermove", { pointerId: 3, clientX: 20, clientY: 20, preventDefault() {} });
  emit(winListeners, "keydown", { key: "Escape", preventDefault() {}, stopPropagation() {} });
  assert.equal(sw.clicks, 1);
  assert.equal(sw.hasAttribute("data-sw-press"), false);

  // RTL flips drag direction: dragging left turns an OFF switch ON.
  dir = "rtl";
  const rtlSw = makeSwitch(false);
  emit(docListeners, "pointerdown", { button: 0, isPrimary: true, pointerId: 4, clientX: 40, clientY: 20, target: rtlSw });
  emit(winListeners, "pointermove", { pointerId: 4, clientX: 28, clientY: 20, preventDefault() {} });
  assert.equal(rtlSw.getAttribute("data-sw-preview"), "true");
  emit(winListeners, "pointerup", { pointerId: 4 });
  assert.equal(rtlSw.clicks, 1);

  // Disabled switch is ignored.
  const disabledSw = makeSwitch(false, true);
  emit(docListeners, "pointerdown", { button: 0, isPrimary: true, pointerId: 5, clientX: 20, clientY: 20, target: disabledSw });
  assert.equal(disabledSw.hasAttribute("data-sw-press"), false);

  // Host switch with child _thumb uses the same absolute path as the studio thumb.
  dir = "ltr";
  const hostSw = makeSwitch(true);
  hostSw.classList = { contains: () => false };
  hostSw.getBoundingClientRect = () => ({ left: 10, top: 10, width: 38, height: 22 });
  hostSw.querySelector = () => ({ getBoundingClientRect: () => ({ width: 16, height: 16 }) });
  emit(docListeners, "pointerdown", { button: 0, isPrimary: true, pointerId: 6, clientX: 38, clientY: 20, target: hostSw });
  emit(winListeners, "pointermove", { pointerId: 6, clientX: 24, clientY: 20, preventDefault() {} });
  assert.equal(hostSw.getAttribute("data-sw-drag"), "1");
  assert.equal(hostSw.props.get("--sw-x"), "2px");
  assert.equal(hostSw.getAttribute("data-sw-preview"), "false");
  emit(winListeners, "pointerup", { pointerId: 6 });
  assert.equal(hostSw.clicks, 1);
  assert.equal(hostSw.props.has("--sw-x"), false);

  // A stale preview must not invert a host update or commit a disabled control.
  for (const change of ["checked","disabled","return"]) {
    const control = makeSwitch(false);
    emit(docListeners,"pointerdown",{button:0,pointerId:20,clientX:10,clientY:0,target:control});
    const move = clientX => emit(winListeners,"pointermove",{pointerId:20,clientX,clientY:0});
    move(18);
    assert.equal(control.getAttribute("data-sw-preview"),"false");
    move(21); move(18);
    assert.equal(control.getAttribute("data-sw-preview"),"true");
    if(change==="checked") control.setAttribute("aria-checked","true");
    if(change==="disabled") control.setAttribute("aria-disabled","true");
    emit(winListeners,"pointerup",{pointerId:20,clientX:change==="return"?12:22});
    assert.equal(control.clicks,0);
    assert.equal(control.props.size,0);
  }

  // Heatmap .csb-usage-tabs supports 1:1 pointer drag across range buttons and Escape cancel.
  dir = "ltr";
  const tabAttrs = new Map();
  const tabProps = new Map();
  const tabListeners = new Map();
  const tabClicks = [];
  let selectedTab = 0;
  const tabButtons = [0, 1, 2].map((idx) => {
    const btnAttrs = new Map([["aria-selected", idx === 0 ? "true" : "false"]]);
    const btn = {
      disabled: false,
      classList: { contains: (cls) => cls === "is-on" && selectedTab === idx },
      closest: (sel) => (sel.includes('role="tab"') ? btn : sel.includes(".csb-usage-tabs") ? usageTabs : null),
      getAttribute: (name) => btnAttrs.get(name) ?? null,
      setAttribute: (name, val) => btnAttrs.set(name, String(val)),
      removeAttribute: (name) => btnAttrs.delete(name),
      hasAttribute: (name) => btnAttrs.has(name),
      click() {
        tabClicks.push(idx);
        selectedTab = idx;
        tabButtons.forEach((item, j) => item.setAttribute("aria-selected", j === idx ? "true" : "false"));
      },
      focus() {},
    };
    return btn;
  });
  const usageTabs = {
    ...makeBus(tabListeners),
    closest: (sel) => (sel.includes(".csb-usage-tabs") ? usageTabs : null),
    querySelectorAll: () => tabButtons,
    getBoundingClientRect: () => ({ left: 100, right: 225, top: 20, width: 125, height: 22 }),
    setAttribute: (name, val) => tabAttrs.set(name, String(val)),
    removeAttribute: (name) => tabAttrs.delete(name),
    hasAttribute: (name) => tabAttrs.has(name),
    setPointerCapture() {},
    hasPointerCapture: () => true,
    releasePointerCapture() {},
    style: { setProperty: (name, val) => tabProps.set(name, val) },
  };
  emit(docListeners, "pointerdown", { button: 0, isPrimary: true, pointerId: 7, clientX: 120, clientY: 30, target: tabButtons[0] });
  emit(winListeners, "pointermove", { pointerId: 7, clientX: 200, clientY: 30, preventDefault() {} });
  assert.equal(tabAttrs.get("data-cap-drag"), "1");
  assert.equal(tabButtons[2].hasAttribute("data-cap-target"), true);
  assert.equal(tabProps.get("--usage-tab-index"), "2.000");
  emit(winListeners, "pointerup", { pointerId: 7 });
  assert.deepEqual(tabClicks, [2]);
  assert.equal(tabAttrs.has("data-cap-drag"), false);
  assert.equal(tabProps.get("--usage-tab-index"), "2");

  // Escape mid-drag cancels heatmap tab drag and restores index 2.
  emit(docListeners, "pointerdown", { button: 0, isPrimary: true, pointerId: 8, clientX: 200, clientY: 30, target: tabButtons[2] });
  emit(winListeners, "pointermove", { pointerId: 8, clientX: 120, clientY: 30, preventDefault() {} });
  emit(winListeners, "keydown", { key: "Escape", preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(tabClicks, [2]);
  assert.equal(tabProps.get("--usage-tab-index"), "2");

  dispose();
  assert.equal(docListeners.get("pointerdown")?.size ?? 0, 0);
});

test("desktop matte switch sheet, crisp squircle tokens, zero glare, and SF-style icon optical stroke weights stay consistent", () => {
  const switchesCss = readFileSync(new URL("../../src/css/switches.css", import.meta.url), "utf8");
  const capsuleCss = readFileSync(new URL("../../src/css/capsule.css", import.meta.url), "utf8");
  const tokensCss = readFileSync(new URL("../../src/css/tokens.css", import.meta.url), "utf8");
  assert.match(switchesCss, /width:38px;height:22px/);
  assert.match(switchesCss, /width:18px;height:18px/);
  assert.match(switchesCss, /\[data-sw-drag\]/);
  assert.doesNotMatch(switchesCss, /backdrop-filter:|calc\(infinity|inset 0 0 0 \.5px/);
  assert.doesNotMatch(capsuleCss, /inset 0 \.[57]/, "capsule tabs stay matte depth without top white glare lines");
  assert.match(tokensCss, /--claude-corner-shape:squircle/);
  assert.doesNotMatch(tokensCss, /superellipse\(|calc\(infinity/);
  assert.match(tokensCss, /--e-spring-snappy:/);

  const mockReact = { createElement: (type, props, ...children) => ({ type, props, children }) };
  const { createSidebarIcons } = initIcons({ isActiveStatusKind: () => false, sidebarStatusLabel: () => "" });
  const icons = createSidebarIcons(mockReact);
  const s12 = icons.glyph("search", 12).props.strokeWidth;
  const s16 = icons.glyph("search", 16).props.strokeWidth;
  const s18 = icons.glyph("search", 18).props.strokeWidth;
  const s20 = icons.glyph("search", 20).props.strokeWidth;
  assert.ok(s12 > s16 && s16 > s18 && s18 > s20, `optical stroke should taper as icon size grows: ${s12}, ${s16}, ${s18}, ${s20}`);
  const mark = icons.MarkIcon({ size: 16, collapsed: false });
  assert.equal(mark.props.className, "csb-mark-svg");
});
