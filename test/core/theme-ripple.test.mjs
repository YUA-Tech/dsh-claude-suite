import test from "node:test";
import assert from "node:assert/strict";
import init from "../../src/features/themeToggle.js";

function fixture(policy = "", supports = true, options = {}) {
  const attrs = new Map([["data-claude-cse-motion-policy", policy]]),
    cleanups = [],
    waves = [],
    transitions = [],
    changes = [];
  const listeners = new Map();
  let button,
    scheme = "light",
    allowed = true;
  const element = () => ({
    nodeType: 1,
    isConnected: true,
    querySelector: () => null,
    remove() {},
    appendChild() {},
    getAttribute: (key) => attrs.get(key),
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
  });
  const anchor = element();
  anchor.getBoundingClientRect = () => ({ left: 90, top: 90, right: 110, bottom: 110, width: 20, height: 20 });
  const doc = {
    body: { hasAttribute: () => false },
    documentElement: element(),
    head: element(),
    createElement: element,
    visibilityState: "visible",
    querySelectorAll: (q) => (q.includes("_titleRow") ? [element()] : []),
    startViewTransition(update) {
      let finish;
      const finished = new Promise((resolve) => (finish = resolve));
      const transition = { ready: Promise.resolve().then(update), finished, skipTransition: finish };
      transitions.push(transition);
      return transition;
    },
  };
  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useRef: (current) => ({ current }),
    useSyncExternalStore: (_, read) => read(),
  };
  const scope = {
    own: (fn) => cleanups.push(fn),
    observer: () => ({ observe() {} }),
    listen(_, type, fn) {
      const list = listeners.get(type) || [];
      list.push(fn);
      listeners.set(type, list);
    },
    dispose: () => cleanups.reverse().forEach((fn) => fn()),
  };
  const host = {
    theme: {
      getTheme: () => ({ active: { colorScheme: scheme } }),
      setTheme: (v) => changes.push((scheme = v)),
    },
  };
  const dispose = init(
    { blocked: () => false, rippleMs: 940 },
    { isZhLocale: () => options.zh === true },
    {},
    { liveUiElement: () => true },
  ).installThemeToggle(
    host,
    React,
    {
      env: {
        document: doc,
        innerWidth: 400,
        innerHeight: 500,
        MutationObserver: class {},
        CSS: { registerProperty() {}, supports: () => supports },
        ...(options.env || {}),
      },
      ReactDOMClient: { createRoot: () => ({ render: (node) => (button = node.type()), unmount() {} }) },
      media: { matches: () => false },
      cssCompute: options.cssCompute === undefined ? { motionScale: () => 1 } : options.cssCompute,
      domBus: { subscribe: () => () => {} },
      cse: {
        resources: { scope: () => scope },
        motion: {
          allowDecoration: () => allowed,
          animate: (_, frames, options) => {
            const wave = {
              frames,
              options,
              cancel() {
                this.cancelled = true;
              },
            };
            waves.push(wave);
            return wave;
          },
        },
      },
    },
  );
  const fire = (type, event) => {
    for (const fn of listeners.get(type) || []) fn(event);
  };
  return {
    doc,
    host,
    fire,
    button,
    dispose,
    attrs,
    waves,
    changes,
    block: () => (allowed = false),
    click() {
      button.props.onClick({ currentTarget: anchor });
      return transitions.at(-1);
    },
  };
}
for (const [policy, supports] of [
  ["limited", true],
  ["", false],
  ["", true],
]) {
  test("theme sweep " + (policy || "normal") + " mask support " + supports, async (t) => {
    const f = fixture(policy, supports);
    t.after(f.dispose);
    const transition = f.click();
    await transition.ready;
    assert.deepEqual(f.changes, ["dark"]);
    const { frames, options } = f.waves[0];
    assert.equal(options.fill, "both");
    assert.equal(options.pseudoElement, "::view-transition-new(root)");
    assert.equal(frames[0].offset, 0);
    assert.equal(frames.at(-1).offset, 1);
    if (policy || !supports) {
      const radii = frames.map((frame) =>
        Number(/^circle\((\d+)px at 100px 100px\)$/.exec(frame.clipPath)[1]),
      );
      assert.equal(radii[0], 12);
      assert.equal(radii.at(-1), 500);
      assert.ok(radii.length > 2 && radii.every((r, i) => !i || r >= radii[i - 1]));
      assert.ok(!f.attrs.has("data-claude-theme-soft"));
    } else {
      assert.equal(frames[0]["--cs-ripple-r"], "18px");
      assert.equal(frames[0]["--cs-ripple-f"], "6px");
      assert.equal(frames.at(-1)["--cs-ripple-r"], "544px");
      assert.equal(frames.at(-1)["--cs-ripple-f"], "44px");
    }
    assert.ok(options.duration === 940);
    transition.skipTransition();
    await transition.finished;
    assert.ok(f.waves[0].cancelled);
    assert.ok(!f.attrs.has("data-claude-theme-ripple"));
    assert.ok(!f.attrs.has("data-csb-theme-ripple-origin"));
  });
}
test("rapid reversal ignores stale updates and pressure cancels the pending wave", async (t) => {
  const f = fixture();
  t.after(f.dispose);
  f.click();
  const last = f.click();
  f.block();
  await last.ready;
  await last.finished;
  assert.deepEqual(f.changes, ["light"]);
  assert.equal(f.waves.length, 0);
  assert.ok(!f.attrs.has("data-claude-theme-ripple"));
});
test("quiet policy, hidden page, missing API and startup failure commit once without a ripple", () => {
  for (const mode of ["quiet", "hidden", "missing", "failure", "blocked"]) {
    const f = fixture(mode);
    if (mode === "hidden") f.doc.visibilityState = "hidden";
    if (mode === "missing") delete f.doc.startViewTransition;
    if (mode === "failure")
      f.doc.startViewTransition = () => {
        throw Error("unavailable");
      };
    if (mode === "blocked") f.block();
    assert.equal(f.click(), undefined);
    assert.deepEqual(f.changes, ["dark"]);
    assert.equal(f.waves.length, 0);
    assert.ok(!f.attrs.has("data-claude-theme-ripple"));
    f.dispose();
  }
});
test("header glyph renders its paths and a completed wave cannot leak into a later switch", async (t) => {
  const f = fixture("limited");
  t.after(f.dispose);
  const glyph = f.button.children[0],
    svg = glyph.type(glyph.props);
  assert.equal(svg.type, "svg");
  assert.equal(svg.props["data-scheme"], "light");
  const first = f.click();
  await first.ready;
  const second = f.click();
  await second.ready;
  assert.equal(f.waves[0].cancelled, true);
  assert.equal(f.waves[1].cancelled, undefined);
  assert.deepEqual(f.changes, ["dark", "light"]);
  f.doc.visibilityState = "hidden";
  f.fire("visibilitychange");
  await second.finished;
  assert.equal(f.waves[1].cancelled, true);
  assert.ok(!f.attrs.has("data-claude-theme-ripple"));
});
test("backgrounding before ready applies the latest theme exactly once", async (t) => {
  const f = fixture();
  t.after(f.dispose);
  const transition = f.click();
  f.doc.visibilityState = "hidden";
  f.fire("visibilitychange");
  await transition.ready;
  assert.deepEqual(f.changes, ["dark"]);
  assert.deepEqual(f.waves, []);
});

test("large desktop viewports (>600k px) force GPU clip-path instead of soft radial mask", async (t) => {
  const attrs = new Map();
  const waves = [];
  const transitions = [];
  const changes = [];
  let scheme = "light";
  let button = null;
  const makeEl = () => ({
    nodeType: 1,
    isConnected: true,
    querySelector: () => null,
    remove() {},
    appendChild() {},
    getAttribute: (key) => attrs.get(key),
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
    style: { setProperty() {}, removeProperty() {} },
  });
  const anchor = makeEl();
  anchor.getBoundingClientRect = () => ({ left: 2500, top: 16, width: 28, height: 28 });
  const doc = {
    body: { hasAttribute: () => false },
    documentElement: makeEl(),
    head: makeEl(),
    createElement: makeEl,
    visibilityState: "visible",
    querySelectorAll: (q) => (q.includes("_titleRow") ? [makeEl()] : []),
    startViewTransition(update) {
      let finish;
      const finished = new Promise((resolve) => (finish = resolve));
      const transition = { ready: Promise.resolve().then(update), finished, skipTransition: finish };
      transitions.push(transition);
      return transition;
    },
  };
  const cleanups = [];
  const scope = {
    own: (fn) => cleanups.push(fn),
    observer: () => ({ observe() {} }),
    listen() {},
    dispose: () => cleanups.reverse().forEach((fn) => fn()),
  };
  const dispose = init(
    { blocked: () => false, rippleMs: 940 },
    { isZhLocale: () => false },
    {},
    { liveUiElement: () => true },
  ).installThemeToggle(
    {
      theme: {
        getTheme: () => ({ active: { colorScheme: scheme } }),
        setTheme: (val) => changes.push((scheme = val)),
      },
    },
    {
      memo: (fn) => fn,
      createElement: (type, props, ...children) => ({ type, props, children }),
      useRef: (current) => ({ current }),
      useSyncExternalStore: (_, read) => read(),
    },
    {
      env: {
        document: doc,
        innerWidth: 2560,
        innerHeight: 1440,
        MutationObserver: class {},
        CSS: { registerProperty() {}, supports: () => true },
      },
      ReactDOMClient: { createRoot: () => ({ render: (node) => (button = node.type()), unmount() {} }) },
      media: { matches: () => false },
      cssCompute: { motionScale: () => 1 },
      domBus: { subscribe: () => () => {} },
      cse: {
        resources: { scope: () => scope },
        motion: {
          allowDecoration: () => true,
          animate: (_, frames, options) => {
            const wave = { frames, options, cancel() {} };
            waves.push(wave);
            return wave;
          },
        },
      },
    },
  );
  t.after(dispose);
  button.props.onClick({ currentTarget: anchor });
  const tr = transitions.at(-1);
  await tr.ready;
  assert.deepEqual(changes, ["dark"]);
  assert.ok(!attrs.has("data-claude-theme-soft"), "large viewport must not enable soft radial mask");
  assert.ok(waves[0].frames[0].clipPath.startsWith("circle("), "must animate pure clip-path: circle()");
  tr.skipTransition();
  await tr.finished;
});

test("theme prewarm and live themeMorph handoff invoke prewarmSvg and morphSvg cleanly", async (t) => {
  const prewarmed = [];
  const morphed = [];
  const svgAttrs = new Map([["data-cs-host-glyph", "0"]]);
  const svgNode = {
    nodeType: 1,
    getAttribute: (k) => svgAttrs.get(k) ?? null,
    setAttribute: (k, v) => svgAttrs.set(k, String(v)),
    style: { setProperty() {} },
  };
  const bodyNode = {
    nodeType: 1,
    ownerSVGElement: svgNode,
    getAttribute: () => "0",
    setAttribute() {},
  };
  const idleQueue = [];
  const doc = {
    body: { hasAttribute: () => false },
    documentElement: {
      getAttribute: () => "",
      setAttribute() {},
      removeAttribute() {},
      style: { setProperty() {}, removeProperty() {} },
    },
    visibilityState: "visible",
    querySelectorAll: (sel) => {
      if (sel.includes("_titleRow")) return [{ nodeType: 1, isConnected: true, appendChild() {} }];
      if (sel.includes("csb-theme-morph")) return [svgNode];
      if (sel.includes("csb-theme-body")) return [bodyNode];
      return [];
    },
    createElement: () => ({
      nodeType: 1,
      isConnected: true,
      setAttribute() {},
      remove() {},
      querySelector: () => null,
    }),
  };
  let scheme = "light";
  let button = null;
  const cleanups = [];
  const env = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    MutationObserver: class {},
    requestIdleCallback: (cb) => { idleQueue.push(cb); return idleQueue.length; },
    cancelIdleCallback: () => {},
    __CLAUDE_SUITE_THEME_MORPH__: {
      prewarmSvg: (svg, opts) => prewarmed.push({ svg, opts }),
      morphSvg: (svg, opts) => morphed.push({ svg, opts }),
      isRunning: () => false,
    },
  };
  const dispose = init(
    { blocked: () => false, rippleMs: 940 },
    { isZhLocale: () => true },
    {},
    { liveUiElement: () => true },
  ).installThemeToggle(
    {
      theme: {
        getTheme: () => ({ active: { colorScheme: scheme } }),
        setTheme: (val) => (scheme = val),
      },
    },
    {
      memo: (fn) => fn,
      createElement: (type, props, ...children) => ({ type, props, children }),
      useRef: (current) => ({ current }),
      useSyncExternalStore: (_, read) => read(),
    },
    {
      env,
      ReactDOMClient: { createRoot: () => ({ render: (node) => (button = node.type()), unmount() {} }) },
      media: { matches: () => false },
      cssCompute: { motionScale: () => 1 },
      domBus: { subscribe: () => () => {} },
      cse: {
        resources: {
          scope: () => ({
            own: (fn) => cleanups.push(fn),
            observer: () => ({ observe() {} }),
            listen() {},
            dispose: () => cleanups.reverse().forEach((fn) => fn()),
          }),
        },
        motion: { allowDecoration: () => true },
      },
    },
  );
  t.after(dispose);
  assert.equal(typeof env.__CLAUDE_SUITE_THEME_PREWARM__, "function");
  assert.ok(idleQueue.length >= 1, "idle prewarm scheduled");
  idleQueue[0]();
  assert.equal(prewarmed.length, 1, "prewarmSvg invoked during idle callback");
  assert.ok(prewarmed[0].opts.sunPath && prewarmed[0].opts.moonPath);

  button.props.onClick({ currentTarget: null });
  assert.equal(morphed.length, 1, "morphSvg invoked on theme toggle");
  assert.equal(morphed[0].opts.targetPhase, 1);
  assert.equal(svgAttrs.get("data-scheme"), "dark");
});

test("mid-wave pointer press reverses the running ripple in place via updatePlaybackRate", async (t) => {
  const f = fixture();
  t.after(f.dispose);
  const tr = f.click();
  await tr.ready;
  const wave = f.waves[0];
  const rates = [];
  wave.playState = "running";
  wave.currentTime = 120;
  wave.updatePlaybackRate = (rate) => rates.push(rate);

  // Simulate pointer press/release/click over the ripple origin (90..110, 90..110).
  f.fire("pointerdown", {
    button: 0,
    isPrimary: true,
    pointerId: 7,
    target: f.doc.documentElement,
    clientX: 100,
    clientY: 100,
  });
  f.fire("pointerup", {
    pointerId: 7,
    target: f.doc.documentElement,
    clientX: 100,
    clientY: 100,
  });
  let prevented = false;
  let stopped = false;
  const click1 = {
    button: 0,
    detail: 1,
    target: f.doc.documentElement,
    clientX: 100,
    clientY: 100,
    preventDefault: () => {
      prevented = true;
      click1.defaultPrevented = true;
    },
    stopPropagation: () => (stopped = true),
  };
  f.fire("click", click1);
  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.deepEqual(rates, [-1], "mid-wave click reverses playback rate in place");

  // Clicking a second time mid-wave restores forward playback rate.
  f.fire("pointerdown", {
    button: 0,
    isPrimary: true,
    pointerId: 8,
    target: f.doc.documentElement,
    clientX: 100,
    clientY: 100,
  });
  f.fire("pointerup", {
    pointerId: 8,
    target: f.doc.documentElement,
    clientX: 100,
    clientY: 100,
  });
  f.fire("click", {
    button: 0,
    detail: 1,
    target: f.doc.documentElement,
    clientX: 100,
    clientY: 100,
    preventDefault() {},
    stopPropagation() {},
  });
  assert.deepEqual(rates, [-1, 1], "second mid-wave click restores forward playback");
  tr.skipTransition();
  await tr.finished;
});

test("localized labels and the CSS motion-scale fallback drive the ripple clock", async (t) => {
  for (const [value, duration] of [["1.5", 1410], ["not-a-number", 940]]) {
    const f = fixture("", true, {
      zh: true,
      cssCompute: null,
      env: { getComputedStyle: () => ({ getPropertyValue: () => value }) },
    });
    t.after(f.dispose);
    assert.equal(f.button.props["aria-label"], "切换为深色模式");
    const tr = f.click();
    await tr.ready;
    assert.deepEqual(f.changes, ["dark"]);
    assert.equal(f.waves.length, 1);
    assert.equal(f.waves[0].options.duration, duration);
    tr.skipTransition();
    await tr.finished;
  }
});
