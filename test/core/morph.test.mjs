// Both glyph changes in this suite are one closed outline interpolating into
// another — the composer send/stop button and the theme disc/crescent — so they
// are tested together: the geometry as pure maths, and the CSS only for the part
// CSS owns (one seat, the clip-path channel, the fallbacks). The first version of
// these tests asserted a cross-fade; that was the bug, not the spec.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bindPrimaryIcons } from "../../src/features/primaryIcon.js";
import {
  SEND_SHAPE,
  STOP_SHAPE,
  alignRings,
  morphPoints,
  pathFromPoints,
  polygonArea,
  resample,
  shapeAt,
} from "../../src/engine/iconMorph.js";
import {
  THEME_SUN,
  THEME_MOON,
  resolveHostThemeGlyphs,
  themeShapeAt,
} from "../../src/engine/themeShape.js";
import initThemeToggle from "../../src/features/themeToggle.js";

const parse = (d) =>
  d
    .replace(/^M/, "")
    .replace(/Z$/, "")
    .split("L")
    .map((pair) => pair.trim().split(/\s+/).map(Number));

const area = (points) => {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum / 2);
};

test("both glyphs resample to the same vertex count", () => {
  assert.equal(SEND_SHAPE.length, STOP_SHAPE.length);
  assert.ok(SEND_SHAPE.length >= 64, "enough vertices to stay smooth");
  for (const [x, y] of [...SEND_SHAPE, ...STOP_SHAPE]) {
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
    assert.ok(x >= 0 && x <= 24 && y >= 0 && y <= 24, "stays inside the 24-unit box");
  }
});

test("endpoints are exact and the middle is a third shape", () => {
  const start = morphPoints(SEND_SHAPE, STOP_SHAPE, 0);
  const end = morphPoints(SEND_SHAPE, STOP_SHAPE, 1);
  assert.deepEqual(start, SEND_SHAPE.map((p) => [...p]));
  assert.deepEqual(end, STOP_SHAPE.map((p) => [...p]));

  const mid = morphPoints(SEND_SHAPE, STOP_SHAPE, 0.5);
  const areaSend = polygonArea(SEND_SHAPE);
  const areaStop = polygonArea(STOP_SHAPE);
  const areaMid = polygonArea(mid);
  assert.ok(Math.abs(areaMid - areaSend) > 1, "the middle is not the arrow");
  assert.ok(Math.abs(areaMid - areaStop) > 1, "the middle is not the square");
  assert.ok(areaMid > 0, "the middle still encloses area");
});

test("every vertex travels monotonically and none jumps across the box", () => {
  let previous = 0;
  for (let i = 1; i <= 10; i++) {
    const a = morphPoints(SEND_SHAPE, STOP_SHAPE, (i - 1) / 10);
    const b = morphPoints(SEND_SHAPE, STOP_SHAPE, i / 10);
    let travelled = 0;
    for (let v = 0; v < a.length; v++) travelled += Math.hypot(b[v][0] - a[v][0], b[v][1] - a[v][1]);
    assert.ok(travelled >= previous - 1e-6, "motion never reverses");
    previous = travelled;
    for (const [x, y] of b) assert.ok(x >= 4 && x <= 20 && y >= 3 && y <= 20, "stays on the seat");
  }
});

test("the emitted path is closed, scaled to the 18px seat and finite", () => {
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const d = shapeAt(t);
    assert.ok(d.startsWith("M") && d.endsWith("Z"));
    const points = parse(pathFromPoints(morphPoints(SEND_SHAPE, STOP_SHAPE, t)));
    assert.equal(points.length, SEND_SHAPE.length);
    for (const [x, y] of points) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
      assert.ok(x >= 3 && x <= 15.5 && y >= 2 && y <= 15.5, "18px seat, 0.75 scale");
    }
  }
});

test("disc and crescent share a vertex count and a box", () => {
  assert.equal(THEME_SUN.length, THEME_MOON.length, "one vertex count for both bodies");
  for (const shape of [THEME_SUN, THEME_MOON]) {
    for (const [x, y] of shape) {
      assert.ok(x >= 0 && x <= 16, `x ${x} leaves the 16-unit box`);
      assert.ok(y >= 0 && y <= 16, `y ${y} leaves the 16-unit box`);
    }
  }
});

test("the crescent is a bite out of the disc, not a smaller disc", () => {
  const sun = area(THEME_SUN);
  const moon = area(THEME_MOON);
  assert.ok(Math.abs(sun - Math.PI * 3.42 ** 2) / sun < 0.05, `disc area ${sun.toFixed(2)}`);
  const ratio = moon / sun;
  assert.ok(ratio > 0.4 && ratio < 0.6, `crescent keeps ${(ratio * 100).toFixed(0)}% of the disc`);
  // A crescent is wider than tall only if it is really cut: the bite pulls one side in.
  const xs = THEME_MOON.map((p) => p[0]);
  const ys = THEME_MOON.map((p) => p[1]);
  assert.ok(Math.max(...xs) - Math.min(...xs) < Math.max(...ys) - Math.min(...ys));
});

test("the midpoint is a third shape, and the path is emitted in the 16-box", () => {
  const sun = area(THEME_SUN);
  const moon = area(THEME_MOON);
  const mid = area(morphPoints(THEME_SUN, THEME_MOON, 0.5));
  assert.ok(mid > Math.min(sun, moon) && mid < Math.max(sun, moon), `mid ${mid.toFixed(2)}`);
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const d = themeShapeAt(t);
    assert.match(d, /^M[-\d.]+ [-\d.]+(L[-\d.]+ [-\d.]+)+Z$/, `path at ${t} is a closed polyline`);
    const nums = d.slice(1, -1).split("L").flatMap((pair) => pair.split(" ").map(Number));
    assert.ok(Math.min(...nums) >= -0.01 && Math.max(...nums) <= 16.01, `coordinates at ${t} stay in the box`);
  }
  assert.equal(themeShapeAt(0), themeShapeAt(0), "deterministic");
});

test("both surfaces paint one outline through clip-path, with no cross-fade", () => {
  // The first implementation faded two glyphs into each other. Neither surface may
  // carry an opacity transition on its glyph any more, and neither may keep a
  // second glyph layer.
  const conversation = fs.readFileSync(new URL("../../src/css/conversation.css", import.meta.url), "utf8");
  assert.match(conversation, /:is\(button\[data-cs-send\],button\[data-cs-stop\]\)::before\{content:""/);
  assert.match(conversation, /clip-path:var\(--cs-icon-shape,none\)/);
  const glyphRules = conversation.match(/:is\(button\[data-cs-send\],button\[data-cs-stop\]\)::before\{[^}]*\}/g) || [];
  for (const rule of glyphRules) {
    assert.doesNotMatch(rule, /opacity\s*:/, "no opacity on the glyph");
    assert.doesNotMatch(rule, /transition\s*:/, "the shape is animated in JS, not by CSS");
  }
  assert.doesNotMatch(conversation, /data-cs-stop\]::after\{mask:/, "no second glyph layer");
  assert.match(conversation, /@media\(forced-colors:active\)\{[^@]*visibility:visible/);

  const studio = fs.readFileSync(new URL("../../src/css/studio.css", import.meta.url), "utf8");
  assert.doesNotMatch(
    studio,
    /button\[class\*="_primary"\]:is\(\[data-cs-send\],\[data-cs-stop\]\)/,
    "studio.css must not paint a second glyph layer over the composer primary button",
  );
  assert.ok(
    SEND_SHAPE.some(([x, y]) => x < 5 && y > 13) && SEND_SHAPE.some(([x, y]) => x > 18 && y < 5),
    "send shape is the bent return arrow",
  );

  const navigation = fs.readFileSync(new URL("../../src/css/navigation.css", import.meta.url), "utf8");
  assert.ok(!/csb-theme-moon|csb-theme-sun\{/.test(navigation), "old glyph rules are gone");
  assert.match(navigation, /\.csb-theme-body\{fill:none/, "the body must stay a stroke, not a fill");
  // The body's own declaration block only; the shared selector line above it also
  // mentions opacity for the rays.
  const own = navigation.split("\n").find((line) => line.startsWith(".csb-theme-body{"));
  assert.ok(own, "the body needs its own rule");
  assert.ok(!/opacity/.test(own), "the body must not fade");
});

test("a fast reverse continues from the outline on screen through the real feature", () => {
  // Drives bindPrimaryIcons itself with a controllable clock. The button is a stub
  // because the selectors are covered elsewhere; what is under test here is the
  // motion: the value a reverse starts from, and whether the old loop is stopped.
  const frames = new Map();
  let serial = 0;
  let clock = 0;
  const observers = [];
  const cleanup = [];
  const writes = [];
  const card = {
    isConnected: true,
    matches: () => true,
    closest: () => null,
    querySelectorAll: () => [button],
  };
  const button = {
    nodeType: 1,
    localName: "button",
    isConnected: true,
    attrs: new Map([
      ["aria-label", "Send"],
      ["aria-busy", "false"],
    ]),
    style: { setProperty: (k, v) => writes.push(v) },
    getAttribute: (k) => button.attrs.get(k) ?? null,
    hasAttribute: (k) => button.attrs.has(k),
    toggleAttribute: (k, on) => {
      if (on) button.attrs.set(k, "");
      else button.attrs.delete(k);
    },
    removeAttribute: (k) => button.attrs.delete(k),
    matches: (sel) => sel.includes("_primary"),
    closest: (sel) =>
      sel.includes("composer-card") ? card : sel.includes("_primary") ? button : null,
    querySelector: (sel) => (sel.includes("rect") ? null : {}),
  };
  card.children = [button];
  const env = {
    document: { querySelectorAll: () => [card] },
    MutationObserver: class {
      constructor(cb) {
        this.cb = cb;
        observers.push(this);
      }
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: (fn) => {
      frames.set(++serial, fn);
      return serial;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    performance: { now: () => clock },
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
  };
  bindPrimaryIcons(env, { subscribe: () => () => {}, recordClosest: () => null }, { own: (fn) => cleanup.push(fn) }, 0);

  const flush = (ms) => {
    clock += ms;
    const batch = [...frames.values()];
    frames.clear();
    for (const fn of batch) fn();
  };
  const flip = (label, hasStop) => {
    button.attrs.set("aria-label", label);
    if (hasStop) button.querySelector = (sel) => (sel.includes("rect") ? {} : null);
    else button.querySelector = (sel) => (sel.includes("rect") ? null : {});
    for (const o of observers) o.cb([{ type: "attributes", attributeName: "aria-label", target: button }]);
  };

  assert.ok(button.hasAttribute("data-cs-send"), "starts as send");
  writes.length = 0;

  flip("stop", true);
  assert.ok(button.hasAttribute("data-cs-stop"), "switched to stop");
  flush(60);
  const inFlight = writes[writes.length - 1];
  assert.notEqual(inFlight, writes[0], "the glyph is travelling");

  // Reverse before the first morph lands.
  flip("Send", false);
  assert.equal(writes[writes.length - 1], inFlight, "the reverse starts where the screen is");
  assert.equal(frames.size, 1, "the old loop was cancelled, not left running");
  flush(400);
  assert.equal(frames.size, 0, "and the loop is released when it settles");

  for (const fn of cleanup) fn();
});

test("resample normalizes reversed ring winding and alignRings minimizes displacement", () => {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
  const reversed = square.slice().reverse();
  const a = resample(square, 16);
  const b = resample(reversed, 16);
  // Resampling a reversed perimeter produces the same oriented walk from the same apex.
  assert.ok(Math.hypot(a[1][0] - b[1][0], a[1][1] - b[1][1]) < 1e-6);

  const rotated = a.slice(5).concat(a.slice(0, 5));
  const aligned = alignRings(a, rotated);
  for (let i = 0; i < a.length; i++) {
    assert.ok(Math.hypot(a[i][0] - aligned[i][0], a[i][1] - aligned[i][1]) < 1e-6);
  }
});

test("themeToggle mounts with live morphTween and only disposes it on scope teardown", () => {
  const cleanups = [];
  const frames = new Map();
  let serial = 0;
  const doc = {
    body: { hasAttribute: () => false },
    documentElement: { getAttribute: () => "", removeAttribute: () => {} },
    querySelectorAll: () => [],
  };
  const { installThemeToggle: install } = initThemeToggle(
    { blocked: () => false },
    { REDUCE_MOTION_QUERY: "(prefers-reduced-motion: reduce)", isZhLocale: () => false },
    { MUTATION_CHILD: 1 },
    { createSvgEl: () => ({}), liveUiElement: () => false },
  );
  let onThemeChange = null;
  const dispose = install(
    {
      on: (ev, cb) => {
        if (ev === "theme/change") onThemeChange = cb;
        return () => {};
      },
      theme: { getTheme: () => ({ active: { colorScheme: "light" } }) },
    },
    { createElement: () => ({}) },
    {
      env: {
        document: doc,
        MutationObserver: class { observe() {} disconnect() {} },
        requestAnimationFrame: (fn) => {
          frames.set(++serial, fn);
          return serial;
        },
        cancelAnimationFrame: (id) => frames.delete(id),
        performance: { now: () => 0 },
        getComputedStyle: () => ({ getPropertyValue: () => "1" }),
        navigator: { language: "en" },
      },
      cse: {
        resources: {
          scope: () => ({
            own: (fn) => cleanups.push(fn),
            listen: () => {},
            observer: (Ctor, cb) => new Ctor(cb),
            dispose: () => cleanups.splice(0).forEach((fn) => fn?.()),
          }),
        },
        motionScale: () => 1,
      },
      domBus: { subscribe: () => () => {} },
      media: { matches: () => false, subscribe: () => () => {} },
    },
  );
  // Triggering theme change while active must schedule an animated morph instead of being pre-disposed.
  const bodyEl = {
    attrs: new Map([["data-cs-shape-t", "0"]]),
    getAttribute: (k) => bodyEl.attrs.get(k) ?? null,
    setAttribute: (k, v) => bodyEl.attrs.set(k, String(v)),
  };
  doc.querySelectorAll = (sel) => (sel === ".csb-theme-body" ? [bodyEl] : []);
  onThemeChange?.({ active: { colorScheme: "dark" } });
  assert.equal(frames.size, 1, "morph schedules an animation frame instead of snapping as disposed");
  assert.equal(bodyEl.attrs.get("d"), themeShapeAt(0));
  cleanups.splice(0).forEach((fn) => fn?.());
  assert.equal(frames.size, 0, "teardown disposes morphTween and cancels in-flight frame");
  dispose?.();
});

test("resolveHostThemeGlyphs extracts live host symbols with exact endpoints and intermediate morph", () => {
  const mkPath = (d, circleR = 0) => ({
    getAttribute: (k) => (k === "d" ? d : null),
    getTotalLength: () => (circleR > 0 ? Math.PI * 2 * circleR : 0),
    getPointAtLength: (len) => {
      const a = (len / (Math.PI * 2 * circleR)) * Math.PI * 2;
      return { x: 8 + circleR * Math.cos(a), y: 8 + circleR * Math.sin(a) };
    },
  });
  const sunD = "M12 8A4 4 0 1 1 4 8A4 4 0 1 1 12 8Z";
  const moonD = "M14 9A6 6 0 1 1 7 2A4 4 0 0 0 14 9Z";
  const rays = ["M8 1v1", "M8 14v1", "M1 8h1", "M14 8h1"];
  const mkSym = (sw, paths) => ({
    getAttribute: (k) => (k === "viewBox" ? "0 0 16 16" : k === "stroke-width" ? String(sw) : null),
    querySelectorAll: () => paths,
  });

  const syms = new Map([
    ["dsw-icon-light-outline-medium", mkSym(1.3, [mkPath(sunD, 4), ...rays.map((r) => mkPath(r))])],
    ["dsw-icon-dark-outline-medium", mkSym(1.3, [mkPath(moonD, 5)])],
    ["dsw-icon-light-outline-regular", mkSym(1, [mkPath(sunD, 4), ...rays.map((r) => mkPath(r))])],
    ["dsw-icon-dark-outline-regular", mkSym(1, [mkPath(moonD, 5)])],
  ]);

  let headerIcon = "dsw-icon-sidebar-outline-regular";
  const doc = {
    getElementById: (id) => syms.get(id) || null,
    querySelectorAll: () => (headerIcon ? [{ getAttribute: () => headerIcon }] : []),
  };

  // Matches adjacent regular weight
  const reg = resolveHostThemeGlyphs(doc);
  assert.equal(reg.fromHost, true);
  assert.equal(reg.weight, "regular");
  assert.equal(reg.strokeWidth, 1);
  assert.deepEqual(reg.rays, rays);
  assert.equal(reg.shapeAt(0), sunD, "resting light returns verbatim native sun body");
  assert.equal(reg.shapeAt(1), moonD, "resting dark returns verbatim native moon body");
  const mid = reg.shapeAt(0.5);
  assert.notEqual(mid, sunD);
  assert.notEqual(mid, moonD);
  assert.match(mid, /^M[-\d.]+ [-\d.]+(L[-\d.]+ [-\d.]+)+Z$/, "midpoint is a closed interpolated polyline");

  // Matches medium weight when header icon is medium and caches per document + weight
  headerIcon = "dsw-icon-sidebar-outline-medium";
  const med1 = resolveHostThemeGlyphs(doc);
  const med2 = resolveHostThemeGlyphs(doc);
  assert.equal(med1.weight, "medium");
  assert.equal(med1.strokeWidth, 1.3);
  assert.equal(med1, med2, "cached per doc and weight");

  // Graceful fallback when sprite is absent
  const fb = resolveHostThemeGlyphs({ getElementById: () => null });
  assert.equal(fb.fromHost, false);
  assert.equal(fb.shapeAt(0), themeShapeAt(0));
});

test("settings appearance keeps host selection and cancels stale theme requests",async()=>{
  let listen, reduced=false;
  const pending=[],clicked=[],animations=[],cleanup=[];
  const doc={
    body:{hasAttribute:()=>false},visibilityState:"visible",
    documentElement:{getAttribute:()=>"",setAttribute(){},removeAttribute(){}},
    querySelectorAll:()=>[],
    startViewTransition(update){
      const ready=Promise.resolve().then(update);
      let end;
      const finished=new Promise(resolve=>{end=resolve});
      const transition={ready,finished,skipTransition:end};
      pending.push(transition);
      return transition;
    }
  };
  const {installThemeToggle}=initThemeToggle({blocked:()=>false},
    {REDUCE_MOTION_QUERY:"reduce",isZhLocale:()=>false},{MUTATION_CHILD:1},{liveUiElement:()=>false});
  installThemeToggle({theme:{getTheme:()=>({})}}, {}, {
    env:{document:doc,MutationObserver:class{},setTimeout:fn=>fn(),innerWidth:1200,innerHeight:800},
    media:{matches:()=>reduced},cssCompute:{motionScale:()=>1},domBus:{subscribe:()=>()=>{}},
    cse:{motion:{allowDecoration:()=>true,animate:(_,frames)=>animations.push(frames)},
      resources:{scope:()=>({own:fn=>cleanup.push(fn),observer:()=>({observe(){}}),
        listen:(_,name,fn)=>{if(name==="click")listen=fn}})}}
  });
  function choose(name){
    let stopped=false;
    const button={isConnected:true,querySelector:()=>null,click:()=>clicked.push(name)};
    listen({target:{closest:()=>button},stopPropagation(){stopped=true},preventDefault(){}});
    return stopped;
  }
  assert.ok(choose("light"));
  assert.ok(choose("system"));
  await Promise.all(pending.map(item=>item.ready));
  assert.deepEqual(clicked,["system"]);
  assert.deepEqual(animations,[[{opacity:0},{opacity:1}]]);
  reduced=true;
  assert.equal(choose("dark"),false);
  cleanup.forEach(fn=>fn?.());
});

test("theme ripple holds its last frame so the old theme cannot flash back", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../../src/features/themeToggle.js", import.meta.url), "utf8");
  assert.match(source, /fill: "both"/);
  assert.match(source, /wave\?\.cancel\?\.\(\)/);
});

test("theme ripple drops the masked soft edge under the limited motion policy", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../../src/features/themeToggle.js", import.meta.url), "utf8");
  assert.match(source, /data-claude-cse-motion-policy"\) !== "limited"/);
});
