import test from "node:test";
import assert from "node:assert/strict";
import {
  FADE_HIGHLIGHT_CSS,
  FADE_DURATION_MS,
  FADE_TAIL_MIN,
  FADE_TAIL_MAX,
  logarithmicOpacity,
  fadeTailSize,
  FADE_BUCKET_PCTS,
  FADE_BUCKETS,
  FADE_FLOOR,
  segmentGraphemeRanges,
  graphemesIn,
  revealPlan,
  revealDuration,
  revealBeat,
  bucketFor,
  fallbackClusters,
  FADE_CATCHUP_MS,
  FADE_SETTLE_MS,
  FADE_SPACING_MS,
  FADE_WASH_PCTS,
  FADE_WASH_MAX_PCT,
  createStreamFadeController,
} from "../../src/engine/streamFade.js";

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("streamFade logarithmicOpacity is monotonic and starts cleanly at FADE_FLOOR", () => {
  // Future units queued ahead of the reveal cursor hold at FADE_FLOOR (0%) until
  // the character-by-character wave reaches them, eliminating whole-line flashes.
  assert.equal(logarithmicOpacity(0), FADE_FLOOR);
  assert.ok(FADE_FLOOR >= 0 && FADE_FLOOR <= 0.1, "floor starts transparent for smooth char-by-char fade");
  assert.equal(logarithmicOpacity(1), 1);
  assert.ok(logarithmicOpacity(0.5) > logarithmicOpacity(0.1));
  assert.ok(logarithmicOpacity(0.9) > logarithmicOpacity(0.5));
  assert.equal(fadeTailSize(0), FADE_TAIL_MIN);
  assert.equal(fadeTailSize(10000), FADE_TAIL_MAX);
  assert.ok(FADE_DURATION_MS >= 180 && FADE_DURATION_MS <= 320);
  assert.equal(FADE_BUCKET_PCTS[0], Math.round(FADE_FLOOR * 100), "the first bucket is the floor itself");
  assert.equal(FADE_BUCKET_PCTS.length, FADE_BUCKETS);
  for (let i = 1; i < FADE_BUCKET_PCTS.length; i++) {
    assert.ok(FADE_BUCKET_PCTS[i] > FADE_BUCKET_PCTS[i - 1], "buckets are increasing");
  }
  assert.equal(FADE_BUCKET_PCTS[FADE_BUCKET_PCTS.length - 1], 100);
});

test("the fade lands softly instead of popping at the last bucket", () => {
  // The curve this replaced rose fastest at the very end, so the last bucket was a
  // seven-point jump from 93% to 100% — the text popped to full opacity at the
  // moment it was supposed to be settling. The last step has to be no larger than
  // the average one, and no bucket may step by more than a few points.
  const steps = FADE_BUCKET_PCTS.slice(1).map((v, i) => v - FADE_BUCKET_PCTS[i]);
  const last = steps[steps.length - 1];
  const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
  assert.ok(last <= mean, `the last step (${last}) is larger than the average (${mean.toFixed(2)})`);
  assert.ok(Math.max(...steps) <= 6, `a bucket steps by ${Math.max(...steps)} points`);
  // And the curve really does flatten at the end rather than only being patched.
  const near = logarithmicOpacity(0.97);
  const end = logarithmicOpacity(1);
  assert.ok(end - near < 0.03, `the last 3% of the fade moves the opacity by ${(end - near).toFixed(3)}`);
});

test("the warm wash is a short arrival, not a band across the line", () => {
  // A highlight background paints the whole line box, so a wash that is still
  // visible halfway through the fade reads as a selected block. It has to be gone
  // by the middle of the timeline and must never rise as the fade goes on.
  for (let i = 1; i < FADE_WASH_PCTS.length; i++) {
    assert.ok(FADE_WASH_PCTS[i] <= FADE_WASH_PCTS[i - 1], "the wash never increases");
  }
  assert.equal(FADE_WASH_PCTS[FADE_WASH_PCTS.length - 1], 0, "settled text carries no wash");
  const half = Math.floor(FADE_WASH_PCTS.length / 2);
  assert.ok(FADE_WASH_PCTS[half] <= 1, `the wash is still ${FADE_WASH_PCTS[half]}% halfway through the fade`);
  const gone = FADE_WASH_PCTS.indexOf(0);
  assert.ok(gone > 0 && gone <= Math.floor(FADE_WASH_PCTS.length * 0.7), `the wash is not gone until bucket ${gone}`);
  assert.ok(FADE_WASH_PCTS[0] <= 10, `the wash starts at ${FADE_WASH_PCTS[0]}%, which is a block rather than a tint`);
});

test("the highlight CSS takes its ink from the theme, never from currentColor in a colour function", () => {
  // Chromium resolves `currentColor` inside a colour function in a highlight rule
  // to the initial colour, so `color-mix(in srgb, currentColor 42%, transparent)`
  // paints fading text black — unreadable on a dark theme. The ink is therefore a
  // theme colour, and this test is what stops the tempting version from coming back.
  const css = FADE_HIGHLIGHT_CSS;
  assert.ok(css.includes("var(--cs-reveal-ink,var(--dsw-alias-label-primary,currentColor))"), "the ink is a theme variable");
  assert.ok(!css.includes("color-mix(in srgb,currentColor"), "currentColor is not used inside a colour function");
  assert.ok(css.includes("background-color:color-mix(in srgb,var(--cs-reveal-wash"), "the wash is a theme variable too");
  assert.ok(css.includes(":is([data-streaming],[data-cs-fade-end])::highlight(cs-fade-0){color:transparent;background-color:transparent}"), "0% bucket stays fully transparent");
});

test("segmentGraphemeRanges keeps CJK, Latin, and multi-codepoint emoji intact", () => {
  const sample = "你好👩‍💻a";
  const ranges = segmentGraphemeRanges(sample);
  assert.equal(ranges.length, 4);
  assert.equal(sample.slice(...ranges[0]), "你");
  assert.equal(sample.slice(...ranges[1]), "好");
  assert.equal(sample.slice(...ranges[2]), "👩‍💻");
  assert.equal(sample.slice(...ranges[3]), "a");
});

test("bucketFor indexes the timeline, so the whole ramp is painted", () => {
  assert.equal(bucketFor(0), 0);
  assert.equal(bucketFor(0.5), FADE_BUCKETS / 2);
  assert.equal(bucketFor(1), FADE_BUCKETS - 1);
  assert.equal(bucketFor(NaN), FADE_BUCKETS - 1, "an unknown progress settles, it does not hide text");
  for (let i = 0; i < FADE_BUCKETS; i++) {
    const p = (i + 0.5) / FADE_BUCKETS;
    assert.equal(bucketFor(p), i, "every bucket is reachable from the timeline");
    const painted = FADE_BUCKET_PCTS[i];
    const curve = Math.round(logarithmicOpacity(p) * 100);
    if (i === FADE_BUCKETS - 1) {
      // The landing bucket is pinned to 100 so the drop at progress 1 is invisible.
      assert.equal(painted, 100);
      assert.ok(curve >= 95, `the landing bucket is ${curve}% on the curve`);
    } else {
      assert.ok(Math.abs(painted - curve) <= 1, `bucket ${i} paints ${painted}%, curve says ${curve}%`);
    }
  }
  assert.equal(FADE_BUCKET_PCTS[0], Math.round(FADE_FLOOR * 100), "the floor is actually painted");
});

test("the wash decays to nothing before the text settles", () => {
  assert.equal(FADE_WASH_PCTS.length, FADE_BUCKETS);
  assert.ok(FADE_WASH_PCTS[0] <= FADE_WASH_MAX_PCT && FADE_WASH_PCTS[0] > 0);
  assert.equal(FADE_WASH_PCTS[FADE_BUCKETS - 1], 0, "settled text carries no wash");
  for (let i = 1; i < FADE_BUCKETS; i++) {
    assert.ok(FADE_WASH_PCTS[i] <= FADE_WASH_PCTS[i - 1], "the wash only ever fades");
  }
});

test("a lone surrogate is a cluster of its own and never widens a window", () => {
  // Malformed UTF-16 still has to obey the window: a lone high surrogate must not
  // drag the window one unit past `to`, which is what a pair would do.
  assert.deepEqual(graphemesIn("\ud800a", 0, 1), [[0, 1]]);
  assert.deepEqual(graphemesIn("\ud800\ud800", 0, 1), [[0, 1]]);
  assert.deepEqual(graphemesIn("a\ud800b\udc00c", 0, 2), [[0, 1], [1, 2]]);
  assert.deepEqual(graphemesIn("a\ud800b\udc00c", 1, 2), [[1, 2]]);
  // A real pair still reaches across the edge.
  assert.deepEqual(graphemesIn("\ud83d\ude00a", 0, 1), [[0, 2]]);
});

test("the painted opacity rises without a jump and the reveal leaves nothing behind", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["流式输出的一行文字"]);
  const h = makeController(doc, { now: 1000 });
  h.ctrl.syncRoot(root, 1000, null);
  const text = nodes[0];
  const before = text.nodeValue;
  text.nodeValue = before + "新增的一段文字";
  h.ctrl.syncRoot(root, h.now, [{ node: text, oldValue: before }]);

  // Every range is the same object from frame to frame, so the bucket it sits in
  // can be tracked: the ramp must climb, never fall, and never skip a third of
  // itself in one frame — that is what a brightness jump looks like.
  let last = new Map();
  let maxStep = 0;
  let paintedFrames = 0;
  for (let frame = 0; frame < 40; frame++) {
    h.paint(1);
    const now = new Map();
    h.registry.forEach((highlight, name) => {
      const bucket = Number(name.replace("cs-fade-", ""));
      for (const range of highlight) now.set(range, bucket);
    });
    if (now.size > 0) paintedFrames++;
    for (const [range, bucket] of now) {
      const prev = last.get(range);
      if (prev === undefined) continue;
      assert.ok(bucket >= prev, `a range fell back from bucket ${prev} to ${bucket}`);
      maxStep = Math.max(maxStep, bucket - prev);
    }
    last = now;
    if (now.size === 0 && frame > 2) break;
  }
  assert.ok(paintedFrames > 5, `only ${paintedFrames} frames painted anything`);
  assert.ok(maxStep >= 1, "the ramp never moved");
  assert.ok(maxStep <= 6, `one frame moved a range ${maxStep} buckets`);

  // And nothing is left behind once the wave has passed.
  for (let i = 0; i < 10; i++) h.paint(1);
  let residual = 0;
  h.registry.forEach((highlight) => { residual += highlight.size; });
  assert.equal(residual, 0, "a painted range survived the ramp");
  const snap = h.ctrl.snapshot();
  assert.equal(snap.items, 0, "an item survived the ramp");
});

test("Lao AM and the other letter-class joins stay one cluster", () => {
  // U+0EB3 is a letter, not a mark, so nothing but the generated class keeps it
  // with the base in front of it.
  // The base is a plain letter on purpose: a base that is itself a mark would send
  // the window to the real segmenter whatever the class says, and the class would
  // never be tested.
  assert.deepEqual(graphemesIn("\u0ea1\u0eb3", 0, 2), [[0, 2]], "Lao KO + AM was split by the fast path");
  assert.deepEqual(graphemesIn("\u0ea1\u0eb3\u0eb2", 0, 1), [[0, 2]], "a window inside the cluster returns it whole");
  assert.deepEqual(graphemesIn("\u0e01\u0e33", 0, 2), [[0, 2]], "Thai KO KAI + SARA AM was split by the fast path");
  assert.deepEqual(graphemesIn("\u0eb1\u0eb3", 0, 2), [[0, 2]]);
  // A Prepend forbids a break after itself, so it stays with what follows it.
  assert.deepEqual(graphemesIn("\u0d15\u0d4e\u0d15", 0, 3), [[0, 1], [1, 3]]);
});

test("without Intl.Segmenter nothing is ever split in half", () => {
  const collect = (text) => {
    const out = [];
    fallbackClusters(text, 0, text.length, (start, end) => out.push([start, end]));
    return out;
  };
  // A combining mark never begins a cluster, a surrogate pair is never halved,
  // CR keeps LF, and a ZWJ sequence stays whole.
  assert.deepEqual(collect("a\u0301"), [[0, 2]]);
  assert.deepEqual(collect("\u{1F600}"), [[0, 2]]);
  assert.deepEqual(collect("\r\n"), [[0, 2]]);
  assert.deepEqual(collect("\u{1F469}\u200d\u{1F469}"), [[0, 5]]);
  // Plain text is still one cluster per code point.
  assert.deepEqual(collect("abc"), [[0, 1], [1, 2], [2, 3]]);
  assert.deepEqual(collect("\u4e2d\u6587"), [[0, 1], [1, 2]]);
  // The degradation may over-merge in the safe direction: a mark and the emoji
  // behind it become one unit rather than one of them being cut in half.
  const merged = collect("a\u0301\u{1F600}b");
  assert.deepEqual(merged, [[0, 4], [4, 5]]);
  // A window that ends inside a cluster still gets the whole cluster.
  const windowed = [];
  fallbackClusters("\u{1F600}\u0301x", 0, 2, (s, e) => windowed.push([s, e]));
  assert.deepEqual(windowed, [[0, 3]]);
});

test("the engine still never splits a cluster when the host has no Intl.Segmenter", () => {
  // The degradation path is only reachable in an environment that lacks the API,
  // so it is exercised in a child process that has had it removed — testing the
  // helper directly would leave the wiring untested.
  const script = [
    "delete Intl.Segmenter;",
    'const m = await import("./src/engine/streamFade.js");',
    'const out = {',
    '  hasSegmenter: typeof Intl.Segmenter !== "undefined",',
    '  ranges: m.segmentGraphemeRanges("a\u0301\u{1F600}b"),',
    '  window: m.graphemesIn("\u{1F600}\u0301", 0, 2),',
    '  lao: m.graphemesIn("\u0eb1\u0eb3", 0, 2),',
    '};',
    "console.log(JSON.stringify(out));",
  ].join("\n");
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: fileURLToPath(new URL("../..", import.meta.url)),
    encoding: "utf8",
  });
  assert.equal(run.status, 0, `child process failed: ${run.stderr}`);
  const out = JSON.parse(run.stdout.trim());
  assert.equal(out.hasSegmenter, false, "the child really has no segmenter");
  // Nothing is cut in half. The degradation over-merges in the safe direction: the
  // mark and the emoji behind it become one unit rather than one of them being
  // split off.
  assert.deepEqual(out.ranges, [[0, 4], [4, 5]], "a mark or a surrogate pair was cut in half");
  assert.deepEqual(out.window, [[0, 3]], "a window inside a pair was cut in half");
  assert.deepEqual(out.lao, [[0, 2]], "Lao AM was cut off from its base");
});

test("a node that shrinks and grows again fades the text that came back", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["流式输出"]);
  const h = makeController(doc, { now: 1000 });
  h.ctrl.syncRoot(root, 1000, null);
  const text = nodes[0];
  // The host renders the tail ...
  const long = "流式输出" + "被截掉的一段";
  text.nodeValue = long;
  h.ctrl.syncRoot(root, h.now, [{ node: text, oldValue: "流式输出" }]);
  h.paint(2);
  // ... then cuts it back, ...
  text.nodeValue = "流式输出";
  h.ctrl.syncRoot(root, h.now, [{ node: text, oldValue: long }]);
  const before = h.ctrl.snapshot().stats.ranges;
  // ... and appends again. The revealed prefix has to follow the node down, or
  // the text that comes back counts as already revealed and never fades.
  text.nodeValue = "流式输出" + "新的一段";
  h.ctrl.syncRoot(root, h.now, [{ node: text, oldValue: "流式输出" }]);
  const after = h.ctrl.snapshot().stats.ranges;
  assert.ok(after > before, `no range was created for the text that came back (${before} → ${after})`);
});

test("a same-length rewrite retires the ranges that were fading over it", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["流式输出"]);
  const h = makeController(doc, { now: 1000 });
  h.ctrl.syncRoot(root, 1000, null);
  const text = nodes[0];
  const before = text.nodeValue;
  text.nodeValue = before + "新增";
  h.ctrl.syncRoot(root, h.now, [{ node: text, oldValue: before }]);
  h.paint(1);
  assert.ok(h.ctrl.snapshot().items > 0, "something is fading");
  // The host rewrites the node to the same length with different characters: the
  // offsets still point at the right places, but not at the same text.
  const current = text.nodeValue;
  text.nodeValue = "完全不同的内容";
  h.ctrl.syncRoot(root, h.now, [{ node: text, oldValue: current }]);
  h.paint(2);
  assert.equal(h.ctrl.snapshot().items, 0, "a range is still painting text it was not created for");
  assert.ok(h.ctrl.snapshot().stats.invalidations > 0, "and the retirement is counted");
});

test("a middle replacement does not fade the tail it grew", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["流式输出"]);
  const h = makeController(doc, { now: 1000 });
  h.ctrl.syncRoot(root, 1000, null);
  const text = nodes[0];
  const before = text.nodeValue;
  h.paint(2);
  const ranges = h.ctrl.snapshot().stats.ranges;
  // The host edits the middle and the node ends up longer. That is a re-render,
  // not new text: nothing may fade, and the index must not claim the tail.
  text.nodeValue = "流式" + "插入" + "输出" + "尾巴";
  h.ctrl.syncRoot(root, h.now, [{ node: text, oldValue: before }]);
  assert.equal(h.ctrl.snapshot().stats.ranges, ranges, "a re-render revealed text");
  // A real append after that still fades, because the index followed the node.
  const mid = text.nodeValue;
  text.nodeValue = mid + "追加";
  h.ctrl.syncRoot(root, h.now, [{ node: text, oldValue: mid }]);
  assert.ok(h.ctrl.snapshot().stats.ranges > ranges, "the append after a rewrite is revealed");
});

// ---- a faithful mini-DOM: elements + text nodes, real TreeWalker semantics ----

class DomNode {
  constructor(nodeType, name, doc) {
    this.nodeType = nodeType;
    this.tagName = nodeType === 1 ? String(name).toUpperCase() : null;
    this.nodeValue = nodeType === 3 ? name : null;
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = doc;
    this.isConnected = false;
    this.attrs = new Map();
    this.style = {};
  }
  appendChild(child) {
    if (child.parentElement) {
      child.parentElement.children = child.parentElement.children.filter((c) => c !== child);
    }
    child.parentElement = this;
    child.isConnected = this.isConnected;
    this.children.push(child);
    if (this.isConnected) markConnected(child);
    this.ownerDocument.version++;
    return child;
  }
  insertBefore(child, ref) {
    if (!ref) return this.appendChild(child);
    if (child.parentElement) {
      child.parentElement.children = child.parentElement.children.filter((c) => c !== child);
    }
    const idx = this.children.indexOf(ref);
    if (idx < 0) return this.appendChild(child);
    child.parentElement = this;
    child.isConnected = this.isConnected;
    this.children.splice(idx, 0, child);
    if (this.isConnected) markConnected(child);
    this.ownerDocument.version++;
    return child;
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  hasAttributes() { return this.attrs.size > 0; }
  remove() {
    if (this.parentElement) {
      this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
    }
    this.parentElement = null;
    markDisconnected(this);
    this.ownerDocument.version++;
  }
  contains(node) { let cur = node; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; }
  closest(selector) { for(let el=this;el;el=el.parentElement) if(el.matches(selector)) return el; return null; }
  matches(selector) {
    if (this.nodeType !== 1) return false;
    const tag = String(this.tagName).toLowerCase();
    const cls = this.getAttribute("class") || "";
    const classes = cls ? cls.split(/\s+/) : [];
    for (const raw of String(selector).split(",")) {
      const s = raw.trim();
      if (!s) continue;
      if (s.startsWith(".")) {
        if (classes.includes(s.slice(1))) return true;
        continue;
      }
      if (s.startsWith("[") && s.endsWith("]")) {
        const inner = s.slice(1, -1);
        const eq = inner.indexOf("=");
        if (eq < 0) {
          if (this.hasAttribute(inner)) return true;
        } else if (inner[eq - 1] === "*") {
          const attr = inner.slice(0, eq - 1);
          const val = inner.slice(eq + 1).replace(/^['"]|['"]$/g, "");
          if ((this.getAttribute(attr) || "").includes(val)) return true;
        } else {
          const attr = inner.slice(0, eq);
          const val = inner.slice(eq + 1).replace(/^['"]|['"]$/g, "");
          if (this.getAttribute(attr) === val) return true;
        }
        continue;
      }
      if (s.toLowerCase() === tag) return true;
    }
    return false;
  }
  compareDocumentPosition(other) {
    if (this === other) return 0;
    if (this.contains(other)) return 16 | 4;
    if (other.contains(this)) return 8 | 2;
    const pathA = ancestorPath(this);
    const pathB = ancestorPath(other);
    let i = 0;
    while (i < pathA.length && i < pathB.length && pathA[i] === pathB[i]) i++;
    if (i === 0) return 1;
    const parent = pathA[i - 1];
    return parent.children.indexOf(pathA[i]) < parent.children.indexOf(pathB[i]) ? 4 : 2;
  }
}

function ancestorPath(node) {
  const path = [];
  let cur = node;
  while (cur) { path.push(cur); cur = cur.parentElement; }
  return path.reverse();
}

function markConnected(node) {
  node.isConnected = true;
  for (const child of node.children) markConnected(child);
}
function markDisconnected(node) {
  node.isConnected = false;
  for (const child of node.children) markDisconnected(child);
}

function makeDoc() {
  const doc = {
    visibilityState: "visible",
    documentElement: { getAttribute: () => "", setAttribute() {} },
  };
  doc.version = 0;
  doc.createElement = (tag) => new DomNode(1, tag, doc);
  doc.createTextNode = (text) => new DomNode(3, text, doc);
  doc.createTreeWalker = (root, whatToShow, filter) => {
    const accepted = [];
    const visit = (node, isRoot) => {
      const show = node.nodeType === 1 ? whatToShow & 1 : whatToShow & 4;
      let accepted_ = show !== 0;
      let rejected = false;
      if (accepted_ && filter && !isRoot) {
        const verdict = filter.acceptNode(node);
        if (verdict === 2) { rejected = true; accepted_ = false; }
        else if (verdict === 1) accepted_ = true;
        else accepted_ = false;
      }
      if (accepted_ && !isRoot) accepted.push(node);
      if (!rejected) for (const child of node.children) visit(child, false);
    };
    let cachedVersion = -1;
    const collect = () => {
      if (cachedVersion === doc.version) return accepted;
      accepted.length = 0;
      visit(root, true);
      cachedVersion = doc.version;
      return accepted;
    };
    collect();
    // Cursor-based like the real TreeWalker and live: moving `currentNode`
    // rewinds the walk, and nodes appended afterwards are still reachable.
    return {
      currentNode: root,
      nextNode() {
        const order = collect();
        const from = order.indexOf(this.currentNode);
        const next = order[from + 1] ?? null;
        if (next) this.currentNode = next;
        return next;
      },
    };
  };
  doc.createRange = () => {
    const range = { startContainer: null, endContainer: null, startOffset: 0, endOffset: 0 };
    range.setStart = (n, o) => { range.startContainer = n; range.startOffset = o; };
    range.setEnd = (n, o) => { range.endContainer = n; range.endOffset = o; };
    return range;
  };
  return doc;
}

function buildReply(doc, paragraphs) {
  const root = doc.createElement("div");
  root.setAttribute("data-streaming", "");
  markConnected(root);
  const nodes = [];
  for (const text of paragraphs) {
    const p = doc.createElement("p");
    const t = doc.createTextNode(text);
    p.appendChild(t);
    root.appendChild(p);
    markConnected(p);
    nodes.push(t);
  }
  return { root, nodes };
}

function makeController(doc, opts = {}) {
  class FakeHighlight extends Set {}
  const registry = new Map();
  const scheduled = [];
  let now = opts.now ?? 1000;
  const ctrl = createStreamFadeController({
    env: {
      document: doc,
      CSS: { highlights: registry },
      StaticRange: opts.StaticRange,
      Highlight: FakeHighlight,
      performance: { now: () => now },
    },
    cse: {
      schedule: (fn) => { scheduled.push(fn); return scheduled.length; },
      cancel: () => {},
    },
    studio: { blocked: () => false, speed: () => 1 },
    media: { matches: () => false },
  });
  return {
    ctrl,
    registry,
    scheduled,
    get now() { return now; },
    set now(v) { now = v; },
    paint(times = 4) {
      for (let i = 0; i < times; i++) {
        const fn = scheduled.shift();
        if (!fn) break;
        now += 16;
        fn();
      }
    },
  };
}

test("streamFade fades only the new tail and prunes code subtrees", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["你好世界"]);
  const pre = doc.createElement("pre");
  const code = doc.createElement("code");
  const codeText = doc.createTextNode("const x = 1;");
  code.appendChild(codeText);
  pre.appendChild(code);
  root.appendChild(pre);
  markConnected(pre);

  const h = makeController(doc);
  // A short opening chunk is inside the minimum tail, so it fades in full.
  assert.equal(h.ctrl.syncRoot(root, h.now), 4);

  nodes[0].nodeValue = "你好世界测试";
  const count = h.ctrl.syncRoot(root, h.now + 40, nodes[0]);
  assert.equal(count, 6, "the two appended graphemes join the tail");

  // The code subtree is pruned: its text is never indexed, never highlighted.
  const stats = h.ctrl.snapshot().stats;
  assert.equal(stats.nodesVisited >= 2, true);
  h.paint(2);
  for (const highlight of h.registry.values()) {
    for (const range of highlight) {
      assert.notEqual(range.startContainer, codeText, "code must never be highlighted");
    }
  }
  h.ctrl.dispose();
  assert.equal(h.registry.size, 0);
});

test("appending text costs one text node, not a whole-root rescan", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["起始文字"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  const baseline = h.ctrl.snapshot().stats;

  for (let i = 0; i < 40; i++) {
    nodes.length;
    const p = doc.createElement("p");
    const t = doc.createTextNode("");
    p.appendChild(t);
    root.appendChild(p);
    markConnected(p);
    nodes.push(t);
    for (let c = 0; c < 6; c++) {
      t.nodeValue += "字";
      h.now += 16;
      h.ctrl.syncRoot(root, h.now, t);
    }
  }
  const after = h.ctrl.snapshot().stats;
  // 240 character-data appends must not trigger a single full rescan.
  assert.equal(after.fullScans, baseline.fullScans, "full rescan on the streaming hot path");
  assert.ok(after.forwardScans >= 40, `paragraph appends should forward-scan, got ${after.forwardScans}`);
  assert.ok(after.nodesVisited < 40 * 40 + 400, `visited ${after.nodesVisited} nodes`);
  h.ctrl.dispose();
});

test("rebuilding the Markdown subtree never re-fades history", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["第一段文字内容很长足够超过最小尾部"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  nodes[0].nodeValue += "追加";
  h.ctrl.syncRoot(root, h.now + 40, nodes[0]);
  const beforeRebuild = h.ctrl.snapshot().stats;

  // Markdown replaces every block: the old text nodes detach and new ones appear.
  for (const child of [...root.children]) child.remove();
  const fresh = doc.createTextNode("第一段文字内容很长足够超过最小尾部追加");
  const p = doc.createElement("p");
  p.appendChild(fresh);
  root.appendChild(p);
  markConnected(p);

  const beforeItems = h.ctrl.snapshot().items;
  const after = h.ctrl.syncRoot(root, h.now + 80, p);
  assert.ok(after <= beforeItems, `rebuild added ${after - beforeItems} ranges`);
  assert.ok(h.ctrl.snapshot().stats.rebuilds >= 1, "the rebuild must be detected");
  assert.ok(beforeRebuild.fullScans >= 1);
  h.ctrl.dispose();
});

test("two panes stream at once and are tracked independently", () => {
  const doc = makeDoc();
  const paneA = buildReply(doc, []);
  const paneB = buildReply(doc, []);
  const h = makeController(doc);
  h.ctrl.syncRoot(paneA.root, h.now);
  h.ctrl.syncRoot(paneB.root, h.now);
  for (const [pane, ch] of [[paneA, "甲"], [paneB, "乙"]]) {
    const p = doc.createElement("p");
    const t = doc.createTextNode(ch);
    p.appendChild(t);
    pane.root.appendChild(p);
    markConnected(p);
    h.now += 16;
    h.ctrl.syncRoot(pane.root, h.now, p);
  }
  assert.equal(h.ctrl.snapshot().activeRoots, 2);
  h.paint(1);
  let ranges = 0;
  for (const highlight of h.registry.values()) ranges += highlight.size;
  assert.equal(ranges, 2, "each pane contributes its own grapheme");
  h.ctrl.clearRoot(paneB.root);
  // A pane that stops streaming lets its last characters land instead of
  // snapping to full opacity; the root is released once they have.
  h.paint(12);
  assert.equal(h.ctrl.snapshot().activeRoots, 1);
  h.ctrl.setBackpressure(2);
  assert.equal(h.ctrl.snapshot().activeRoots, 0);
  for (const highlight of h.registry.values()) assert.equal(highlight.size, 0);
  h.ctrl.dispose();
});

test("backpressure 2 clears immediately and level 0 restores the fade", () => {
  const doc = makeDoc();
  const { root } = buildReply(doc, []);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.ctrl.setBackpressure(2);
  assert.equal(h.ctrl.snapshot().disabled, true);
  assert.equal(h.ctrl.snapshot().activeRoots, 0);
  h.ctrl.setBackpressure(1);
  assert.equal(h.ctrl.snapshot().disabled, true, "level 1 stays paused");
  h.ctrl.setBackpressure(0);
  assert.equal(h.ctrl.snapshot().disabled, false);
  h.ctrl.dispose();
});


test("growth in an earlier paragraph is history, not a fade", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["第一段文字内容够长可以渐显结束", "第二段已经稳定不再变化"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  const before = h.ctrl.snapshot().items;
  const scans = h.ctrl.snapshot().stats.fullScans;
  // A citation badge lands in the first paragraph after the tail moved on.
  nodes[0].nodeValue += "引用";
  const after = h.ctrl.syncRoot(root, h.now + 40, nodes[0]);
  assert.equal(after, before, "no new fade items for an edit above the tail");
  // Nothing stores an absolute offset any more, so an edit above the tail is
  // recognised by position alone and costs neither a rescan nor a repair.
  assert.equal(h.ctrl.snapshot().stats.fullScans, scans, "an edit above the tail is not a rescan");
  assert.equal(h.ctrl.snapshot().stats.rebuilds, 0, "and not a rebuild either");
  h.ctrl.dispose();
});

test("an unhinted append at the tail fades the new text and leaves history alone", () => {
  // A multi-record batch arrives with no single target. The tail still grew, and
  // its own length is the truth: folding that growth in is what keeps the next
  // delta measured against the right base. What must not happen is the prefix
  // that was already on screen fading a second time.
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["开头这一段足够长所以已经全部显示", "结尾这一段也在屏幕上稳定了"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.paint(3);
  const settled = h.ctrl.snapshot().items;
  const oldLength = nodes[1].nodeValue.length;

  nodes[1].nodeValue += "，再补一句";
  const after = h.ctrl.syncRoot(root, h.now + 30, null);
  assert.equal(h.ctrl.snapshot().stats.rebuilds, 0, "it stays on the forward path");
  assert.ok(after > settled, "the appended text is faded, not silently skipped");

  h.paint(2);
  let inPrefix = 0;
  let inNew = 0;
  for (const highlight of h.registry.values()) {
    for (const range of highlight) {
      if (range.startContainer !== nodes[1]) continue;
      if (range.startOffset < oldLength) inPrefix++;
      else inNew++;
    }
  }
  assert.equal(inPrefix, 0, "text that was already visible must not fade again");
  assert.ok(inNew > 0, "the appended characters carry the fade");
  h.ctrl.dispose();
});

test("a shrink at the tail needs no repair and never leaves a range past the node", () => {
  // Lengths are indexed per node. Shrinking the tail preserves preceding entries.
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["第一段内容", "第二段内容更多一些文字"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  const scans = h.ctrl.snapshot().stats.fullScans;

  nodes[1].nodeValue = nodes[1].nodeValue.slice(0, 4);
  h.ctrl.syncRoot(root, h.now + 30, null);
  assert.equal(h.ctrl.snapshot().stats.fullScans, scans, "a shrink costs no rescan");
  h.paint(2);
  for (const highlight of h.registry.values()) {
    for (const range of highlight) {
      if (range.startContainer !== nodes[1]) continue;
      assert.ok(range.endOffset <= 4, "no range points past the shortened node");
    }
  }
  h.ctrl.dispose();
});

test("fade ranges never split a grapheme cluster", () => {
  const doc = makeDoc();
  const { root } = buildReply(doc, ["家庭成员👨‍👩‍👧‍👦一起出现"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.paint(3);
  const node = root.children[0].children[0];
  const value = node.nodeValue;
  const boundaries = new Set([0, value.length]);
  for (const [s, e] of segmentGraphemeRanges(value)) {
    boundaries.add(s);
    boundaries.add(e);
  }
  let checked = 0;
  for (const highlight of h.registry.values()) {
    for (const range of highlight) {
      if (range.startContainer !== node) continue;
      assert.ok(boundaries.has(range.startOffset), `start ${range.startOffset} is a grapheme boundary`);
      assert.ok(boundaries.has(range.endOffset), `end ${range.endOffset} is a grapheme boundary`);
      checked++;
    }
  }
  assert.ok(checked > 0, "at least one range was inspected");
  h.ctrl.dispose();
});

test("graphemesIn never emits a boundary that is not a real grapheme boundary", () => {
  // Mixed alphabets: Han, Latin, combining marks, Devanagari, Hangul jamo,
  // emoji, ZWJ chains, variation selectors and CRLF. Every offset the windowed
  // fast path produces must also be a boundary the real segmenter produces —
  // a cheaper path that splits a cluster is exactly the bug the floor was
  // raised to avoid.
  const alphabet = [
    "段", "a", "e", "\u0301", "\u0915", "\u094d", "\u0937",
    "\u1100", "\u1161", "\ud83d\ude00", "\u200d", "\ud83d\udc69",
    "\ufe0f", "\r", "\n", " ", "!", "\u30ab", "\u3099",
  ];
  let seed = 987654321;
  const rand = (n) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  for (let round = 0; round < 300; round++) {
    let text = "";
    const len = 1 + rand(14);
    for (let i = 0; i < len; i++) text += alphabet[rand(alphabet.length)];
    const real = new Set([0, text.length]);
    for (const seg of segmenter.segment(text)) {
      real.add(seg.index);
      real.add(seg.index + seg.segment.length);
    }
    for (let from = 0; from <= text.length; from++) {
      const pairs = graphemesIn(text, from, text.length);
      for (const [s, e] of pairs) {
        assert.ok(real.has(s), `"${text}" offset ${s} is not a boundary`);
        assert.ok(real.has(e), `"${text}" offset ${e} is not a boundary`);
        assert.ok(e > s, "a range must be non-empty");
      }
    }
  }
});

test("plain Han and Latin text never reaches the segmenter", () => {
  // The fixed cost of Intl.Segmenter.segment() is about 12 µs per call, which on
  // a five-character append is most of the scan. Text with no joining unit is
  // split by offset, which must show up as one single-unit range per code unit.
  for (const text of ["段落内容测试文本", "plain ascii reply", "段落 mixed 文本 ok"]) {
    const pairs = graphemesIn(text, 0, text.length);
    assert.equal(pairs.length, text.length, `${text} is split per code unit`);
    pairs.forEach(([s, e], i) => {
      assert.equal(s, i);
      assert.equal(e, i + 1);
    });
  }
});

test("a cluster straddling the append point stays whole", () => {
  // A ZWJ arriving in a later tick must re-read the emoji it joins instead of
  // leaving half a family behind. The window is allowed to start before `from`
  // for exactly this reason.
  const base = "\ud83d\udc68"; // man
  const joined = base + "\u200d\ud83d\udc69"; // man + ZWJ + woman
  const pairs = graphemesIn(joined, base.length, joined.length);
  assert.equal(pairs.length, 1, "the joined cluster is one range");
  assert.equal(pairs[0][0], 0, "the range rewinds to the start of the cluster");
  assert.equal(pairs[0][1], joined.length);

  // A surrogate pair arriving in two ticks behaves the same way.
  const half = "\ud83d";
  const whole = half + "\ude00";
  const emoji = graphemesIn(whole, half.length, whole.length);
  assert.equal(emoji.length, 1);
  assert.equal(emoji[0][0], 0);
  assert.equal(emoji[0][1], 2);
});

test("graphemesIn stops at the end of the window", () => {
  // The window is a window: a cluster that starts at or after `to` belongs to the
  // next pass, and a cluster that straddles `to` is returned whole rather than
  // cut, because cutting one is the defect this function exists to prevent.
  assert.deepEqual(graphemesIn("abcdef", 1, 4), [
    [1, 2],
    [2, 3],
    [3, 4],
  ]);
  assert.deepEqual(graphemesIn("abc", 0, 0), []);
  const text = "a\u0301b";
  assert.deepEqual(graphemesIn(text, 0, 1), [[0, 2]], "a straddling cluster is never cut");
  assert.deepEqual(graphemesIn(text, 2, 3), [[2, 3]], "and nothing past the window is returned");
  // A window that ends inside a surrogate pair moves onto the pair's end.
  const emoji = "\ud83d\ude00x";
  assert.deepEqual(graphemesIn(emoji, 0, 1), [[0, 2]]);
});

test("a cluster longer than any fixed look-behind stays whole", () => {
  // Include arbitrarily long joins and parity-dependent flag runs.
  const chain = "\ud83d\udc68" + "\u200d\ud83d\udc69".repeat(8);
  const flags = "\ud83c\uddef\ud83c\uddf5".repeat(5);
  const combining = "e" + "\u0301".repeat(24);
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  for (const text of [chain, flags, combining]) {
    const real = new Set([0, text.length]);
    for (const seg of segmenter.segment(text)) {
      real.add(seg.index);
      real.add(seg.index + seg.segment.length);
    }
    for (let from = 1; from < text.length; from++) {
      const pairs = graphemesIn(text, from, text.length);
      for (const [s, e] of pairs) {
        assert.ok(real.has(s), `"${text.slice(0, 12)}…" offset ${s} is not a boundary`);
        assert.ok(real.has(e), `"${text.slice(0, 12)}…" offset ${e} is not a boundary`);
      }
      assert.ok(pairs.length > 0, `from ${from} returns the cluster it lands in`);
    }
    assert.ok(text.length > 16, "the fixture is longer than the old look-behind");
  }
  // A window that starts inside the ZWJ chain still returns the whole cluster.
  const inside = graphemesIn(chain, chain.length - 3, chain.length);
  assert.equal(inside.length, 1);
  assert.equal(inside[0][0], 0);
  assert.equal(inside[0][1], chain.length);
});

test("revealPlan keeps a normal reply per grapheme and merges a burst", () => {
  const normal = revealPlan({ chars: 5, rateCps: 300 });
  assert.equal(normal.unitSize, 1, "five characters at normal speed stay five units");
  assert.ok(normal.spacing > 2 && normal.spacing < 24);
  const burst = revealPlan({ chars: 600, rateCps: 30000 });
  assert.ok(burst.unitSize > 1, "a burst is revealed in larger pieces");
  assert.ok(burst.unitSize * burst.maxUnits >= 600, "and still covers every character");
  const slow = revealPlan({ chars: 1, rateCps: 10 });
  assert.equal(slow.unitSize, 1);
  assert.equal(slow.spacing, 24, "a slow reply spreads its units as far as it may");
  const unknown = revealPlan({ chars: 10, rateCps: 0 });
  assert.equal(unknown.spacing, FADE_SPACING_MS);
  assert.equal(unknown.unitSize, 1);
  assert.equal(revealDuration(0), FADE_DURATION_MS);
  assert.ok(revealDuration(1200) < FADE_DURATION_MS, "a fast reply shortens the ramp");
});

test("clause and sentence marks add a reading beat to the reveal wave", () => {
  assert.equal(revealBeat(""), 0);
  assert.equal(revealBeat("中"), 0);
  assert.equal(revealBeat("。" ), 1.2);
  assert.equal(revealBeat("?"), 1.2);
  assert.ok(revealBeat("。") > revealBeat("；"));
  assert.ok(revealBeat("；") > revealBeat("，"));
  assert.equal(revealBeat("真的吗？”"), 1.2, "a closing quote rides with its mark");
  assert.equal(revealBeat("\n"), 1.2, "a line break is a longer breath");
  assert.equal(revealBeat("  "), 0, "plain whitespace is not a beat");
  assert.equal(revealBeat("，"), revealBeat(","), "full-width and ASCII share a beat");

  // The same three appended graphemes take longer to schedule when the middle
  // one ends a clause: the wave visits units in order and inserts the beat
  // after that unit rather than at the batch boundary.
  const waveAt = (tail) => {
    const doc = makeDoc();
    const { root, nodes } = buildReply(doc, ["开头这一段文字已经足够长所以不会被当作开场整体渐显处理"]);
    const h = makeController(doc);
    h.ctrl.syncRoot(root, h.now);
    h.paint(4);
    nodes[0].nodeValue += tail;
    h.ctrl.syncRoot(root, h.now + 16, nodes[0]);
    const at = h.ctrl.snapshot().reveal.waveAt;
    h.ctrl.dispose();
    return at - h.now;
  };
  assert.ok(waveAt("甲。甲") > waveAt("甲甲甲"), "a clause mark holds the next unit back");

  // The catch-up compression still owns the end of the schedule: a burst of
  // punctuated units cannot stretch past its window.
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["开头这一段文字已经足够长所以不会被当作开场整体渐显处理"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.paint(4);
  nodes[0].nodeValue += "字。".repeat(400);
  h.ctrl.syncRoot(root, h.now + 16, nodes[0]);
  assert.ok(h.ctrl.snapshot().reveal.waveAt <= h.now + FADE_CATCHUP_MS + 60, "beats are compressed with the wave");
  h.ctrl.dispose();
});

test("the reveal is one continuous wave across batches", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["开头这一段文字已经足够长所以不会被当作开场整体渐显处理"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.paint(4);
  // Two appends land in separate passes, the way a coalesced batch does.
  nodes[0].nodeValue += "第一批次追加的文字";
  h.ctrl.syncRoot(root, h.now + 16, nodes[0]);
  nodes[0].nodeValue += "第二批次追加的文字";
  h.ctrl.syncRoot(root, h.now + 16, nodes[0]);
  h.paint(1);
  const seen = [];
  for (const [name, highlight] of h.registry) {
    const bucket = Number(name.replace("cs-fade-", ""));
    for (const range of highlight) {
      if (range.startContainer !== nodes[0]) continue;
      seen.push({ at: range.startOffset, bucket });
    }
  }
  seen.sort((a, b) => a.at - b.at);
  assert.ok(seen.length >= 8, `the appended text is fading, got ${seen.length} ranges`);
  for (let i = 1; i < seen.length; i++) {
    assert.ok(
      seen[i].bucket <= seen[i - 1].bucket,
      `opacity rises again at offset ${seen[i].at} — the wave restarted at a batch boundary`,
    );
  }
  h.ctrl.dispose();
});

test("a burst is revealed as one sweep that still covers every character", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["开头这一段文字已经足够长所以不会被当作开场整体渐显处理"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.paint(4);
  const before = nodes[0].nodeValue.length;
  nodes[0].nodeValue += "突发".repeat(300);
  h.ctrl.syncRoot(root, h.now + 16, nodes[0]);
  h.paint(1);
  const ranges = [];
  for (const highlight of h.registry.values()) {
    for (const range of highlight) {
      if (range.startContainer === nodes[0]) ranges.push(range);
    }
  }
  const covered = new Set();
  for (const range of ranges) {
    for (let i = range.startOffset; i < range.endOffset; i++) covered.add(i);
  }
  assert.equal(covered.size, 600, "every appended character is under the reveal");
  assert.ok(ranges.length <= 96, `a burst is a sweep, not ${ranges.length} separate animations`);
  assert.ok(ranges.length >= 2, "and it is still a wave");
  assert.ok(
    ranges.every((range) => range.startOffset >= before),
    "the burst never reaches back into text that was already on screen",
  );
  // The whole sweep lands inside the catch-up window instead of queueing.
  const started = h.now;
  h.paint(40);
  assert.equal(h.ctrl.snapshot().items, 0, "the burst settles");
  assert.ok(h.now - started <= FADE_CATCHUP_MS + 400, "and it settles promptly");
  h.ctrl.dispose();
});

test("a cluster completed by a later tick extends its item instead of re-fading", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["开头这一段文字已经足够长所以不会被当作开场整体渐显处理"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.paint(4);
  nodes[0].nodeValue += "\ud83d\udc68";
  h.ctrl.syncRoot(root, h.now + 16, nodes[0]);
  h.paint(1);
  const first = [...h.registry.values()]
    .flatMap((set) => [...set])
    .filter((range) => range.startContainer === nodes[0]);
  assert.equal(first.length, 1, "the emoji is one range");
  // The joiner and the second emoji arrive in the next tick.
  nodes[0].nodeValue += "\u200d\ud83d\udc69";
  h.ctrl.syncRoot(root, h.now + 16, nodes[0]);
  h.paint(1);
  const second = [...h.registry.values()]
    .flatMap((set) => [...set])
    .filter((range) => range.startContainer === nodes[0]);
  assert.equal(second.length, 1, "still one range for one cluster");
  assert.equal(second[0], first[0], "the same range was extended, not replaced");
  assert.equal(second[0].startOffset, first[0].startOffset);
  assert.equal(second[0].endOffset, nodes[0].nodeValue.length);
  h.ctrl.dispose();
});

test("a cluster completed after its item settled is left alone", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["开头这一段文字已经足够长所以不会被当作开场整体渐显处理"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.paint(4);
  nodes[0].nodeValue += "\ud83d\udc68";
  h.ctrl.syncRoot(root, h.now + 16, nodes[0]);
  h.paint(30);
  assert.equal(h.ctrl.snapshot().items, 0, "the first half has settled");
  nodes[0].nodeValue += "\u200d\ud83d\udc69";
  h.ctrl.syncRoot(root, h.now + 16, nodes[0]);
  h.paint(1);
  const ranges = [...h.registry.values()]
    .flatMap((set) => [...set])
    .filter((range) => range.startContainer === nodes[0]);
  assert.equal(ranges.length, 0, "settled text is never faded a second time");
  h.ctrl.dispose();
});

test("a batch that touches two text nodes reconciles both", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["第一段文字已经足够长所以不会被当作开场整体渐显处理", "第二段尾巴"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.paint(4);
  const p = doc.createElement("p");
  const t = doc.createTextNode("新的一段内容");
  p.appendChild(t);
  root.appendChild(p);
  markConnected(p);
  nodes[1].nodeValue += "补";
  h.ctrl.syncRoot(root, h.now + 16, [
    { node: nodes[1], oldValue: "第二段尾巴" },
    { node: t, oldValue: null },
  ]);
  h.paint(1);
  const onTail = [];
  const onNew = [];
  for (const highlight of h.registry.values()) {
    for (const range of highlight) {
      if (range.startContainer === nodes[1]) onTail.push(range);
      if (range.startContainer === t) onNew.push(range);
    }
  }
  assert.equal(onTail.length, 1, "the grown tail fades its new character");
  assert.equal(onTail[0].startOffset, 5, "and only that character");
  assert.ok(onNew.length > 0, "the new paragraph fades too");
  h.ctrl.dispose();
});

test("a node whose text was replaced is not faded", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["第一段文字已经足够长所以不会被当作开场整体渐显处理", "第二段尾巴"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.paint(4);
  // A tool result is rewritten in place: longer, but not appended to.
  nodes[1].nodeValue = "完全替换成的一段新文字";
  h.ctrl.syncRoot(root, h.now + 16, [{ node: nodes[1], oldValue: "第二段尾巴" }]);
  h.paint(1);
  const ranges = [...h.registry.values()]
    .flatMap((set) => [...set])
    .filter((range) => range.startContainer === nodes[1]);
  assert.equal(ranges.length, 0, "rewritten text is history, not a reveal");
  h.ctrl.dispose();
});

test("a reply that stops streaming settles its last characters", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, ["开头这一段文字已经足够长所以不会被当作开场整体渐显处理"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.paint(4);
  nodes[0].nodeValue += "收尾的几个字";
  h.ctrl.syncRoot(root, h.now + 16, nodes[0]);
  h.paint(1);
  const live = h.ctrl.snapshot().items;
  assert.ok(live > 0, "the tail is still fading");
  h.ctrl.clearRoot(root);
  assert.equal(h.ctrl.snapshot().items, live, "releasing does not snap the text");
  h.paint(12);
  assert.equal(h.ctrl.snapshot().items, 0, "the fade lands on its own");
  assert.equal(h.ctrl.snapshot().activeRoots, 0, "and the root is released");
  assert.ok(FADE_SETTLE_MS <= FADE_DURATION_MS, "settling is never slower than the fade");
  h.ctrl.dispose();
});

test("non-tail insertion before the tail rebuilds without re-fading history", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, [
    "第一段已经超过最小揭示长度所以不会整体渐显",
    "第二段也是稳定历史文字",
  ]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  h.paint(2);

  // Insert a citation/callout block before the tail paragraph.
  const insertedP = doc.createElement("p");
  const insertedText = doc.createTextNode("前插注释");
  insertedP.appendChild(insertedText);
  root.insertBefore(insertedP, root.children[1]);

  const beforeRanges = h.ctrl.snapshot().stats.ranges;
  h.ctrl.syncRoot(root, h.now + 16, { chars: [], added: [insertedP], hasRemoved: false });
  assert.equal(h.ctrl.snapshot().stats.rebuilds, 1, "non-tail insert triggers order rebuild");
  assert.equal(h.ctrl.snapshot().stats.ranges, beforeRanges, "inserted non-tail text does not fade");

  // Tail appends after the non-tail insertion still fade cleanly on the incremental path.
  const before = nodes[1].nodeValue;
  nodes[1].nodeValue = before + "新增";
  const scans = h.ctrl.snapshot().stats.fullScans;
  h.ctrl.syncRoot(root, h.now + 16, [{ node: nodes[1], oldValue: before }]);
  h.paint(1);
  assert.equal(h.ctrl.snapshot().stats.fullScans, scans, "post-rebuild tail append stays incremental");
  const tailRanges = [...h.registry.values()]
    .flatMap((set) => [...set])
    .filter((r) => r.startContainer === nodes[1]);
  assert.equal(tailRanges.length, 2, "new tail characters still fade");
  h.ctrl.dispose();
});

test("non-tail deletion retires fading ranges over removed nodes immediately", () => {
  const doc = makeDoc();
  const { root } = buildReply(doc, ["第一段已经足够长所以不会被当作开场整体渐显处理"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  const pFade = doc.createElement("p");
  const tFade = doc.createTextNode("正在渐显的一段话");
  pFade.appendChild(tFade);
  root.appendChild(pFade);
  h.ctrl.syncRoot(root, h.now + 16, pFade);
  h.paint(1);
  assert.ok(h.ctrl.snapshot().items > 0);

  // Add a newer tail, then delete the earlier fading paragraph.
  const pTail = doc.createElement("p");
  const tTail = doc.createTextNode("最新尾巴");
  pTail.appendChild(tTail);
  root.appendChild(pTail);
  h.ctrl.syncRoot(root, h.now + 16, pTail);
  pFade.remove();
  h.ctrl.syncRoot(root, h.now + 16, { chars: [], added: [], hasRemoved: true });

  assert.ok(h.ctrl.snapshot().stats.invalidations > 0, "removed fading node retires immediately");
  for (const set of h.registry.values()) {
    for (const r of set) {
      assert.notEqual(r.startContainer, tFade, "removed node has no surviving highlight range");
    }
  }
  h.ctrl.dispose();
});

test("reordering an earlier node past the tail triggers rebuild without re-fading", () => {
  const doc = makeDoc();
  const { root, nodes } = buildReply(doc, [
    "第一段足够长的历史文本用来验证移动重排不会重复渐显",
    "第二段也是足够长的历史文本",
  ]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  const beforeRanges = h.ctrl.snapshot().stats.ranges;

  // Move the first paragraph after the second paragraph.
  const firstP = root.children[0];
  root.appendChild(firstP);
  h.ctrl.syncRoot(root, h.now + 16);
  assert.equal(h.ctrl.snapshot().stats.rebuilds, 1, "reordering past tail triggers rebuild");
  assert.equal(h.ctrl.snapshot().stats.ranges, beforeRanges, "moved history is never re-faded");

  // Appending to the new tail works cleanly.
  const before = nodes[0].nodeValue;
  nodes[0].nodeValue = before + "尾";
  h.ctrl.syncRoot(root, h.now + 16, [{ node: nodes[0], oldValue: before }]);
  assert.ok(h.ctrl.snapshot().stats.ranges > beforeRanges, "appending to the new tail fades");
  h.ctrl.dispose();
});

test("reparenting a fading node into an excluded element retires its ranges", () => {
  const doc = makeDoc();
  const { root } = buildReply(doc, ["第一段足够长的历史文本"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  const p = doc.createElement("p");
  const t = doc.createTextNode("待转入代码的文字");
  p.appendChild(t);
  root.appendChild(p);
  h.ctrl.syncRoot(root, h.now + 16, p);
  h.paint(1);
  assert.ok(h.ctrl.snapshot().items > 0);

  const code = doc.createElement("code");
  p.appendChild(code);
  code.appendChild(t);
  h.ctrl.syncRoot(root, h.now + 16, { chars: [], added: [code], hasRemoved: true });
  h.paint(1);
  for (const set of h.registry.values()) {
    for (const r of set) {
      assert.notEqual(r.startContainer, t, "node moved inside <code> must not remain highlighted");
    }
  }
  h.ctrl.dispose();
});

test("links, syntax tokens, inline colour and semantic tags stay unhighlighted while prose fades", () => {
  const doc = makeDoc();
  const { root } = buildReply(doc, ["开头这一段文字已经足够长所以不会被当作开场整体渐显处理"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);

  const p = doc.createElement("p");
  const plain = doc.createTextNode("普通");
  const link = doc.createElement("a");
  link.setAttribute("href", "https://example.com");
  const linkText = doc.createTextNode("链接");
  link.appendChild(linkText);
  const shiki = doc.createElement("span");
  shiki.setAttribute("class", "shiki");
  const shikiText = doc.createTextNode("const");
  shiki.appendChild(shikiText);
  const colored = doc.createElement("span");
  colored.style.color = "rgb(173, 85, 57)";
  const coloredText = doc.createTextNode("着色");
  colored.appendChild(coloredText);
  const mark = doc.createElement("mark");
  const markText = doc.createTextNode("高亮");
  mark.appendChild(markText);
  const del = doc.createElement("del");
  const delText = doc.createTextNode("删除");
  del.appendChild(delText);
  p.appendChild(plain);
  p.appendChild(link);
  p.appendChild(shiki);
  p.appendChild(colored);
  p.appendChild(mark);
  p.appendChild(del);
  root.appendChild(p);

  h.ctrl.syncRoot(root, h.now + 16, p);
  h.paint(1);

  const highlightedNodes = new Set();
  for (const set of h.registry.values()) {
    for (const r of set) highlightedNodes.add(r.startContainer);
  }
  assert.equal(highlightedNodes.has(plain), true, "plain prose fades normally");
  assert.equal(highlightedNodes.has(linkText), false, "link keeps its own colour");
  assert.equal(highlightedNodes.has(shikiText), false, "syntax token keeps its colour");
  assert.equal(highlightedNodes.has(coloredText), false, "inline coloured span keeps its colour");
  assert.equal(highlightedNodes.has(markText), false, "<mark> keeps native semantic highlight");
  assert.equal(highlightedNodes.has(delText), false, "<del> keeps native semantic treatment");
  h.ctrl.dispose();
});

test("the mounted fade style marks itself transient so cssCompute skips global invalidation", () => {
  const doc = makeDoc();
  const styles = [];
  doc.head = { appendChild: (el) => styles.push(el) };
  const origCreate = doc.createElement;
  doc.createElement = (tag) => {
    const el = origCreate(tag);
    if (tag === "style") el.remove = () => { el.isConnected = false; };
    return el;
  };
  const { root } = buildReply(doc, ["短"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root, h.now);
  assert.equal(styles.length, 1);
  assert.equal(styles[0].getAttribute("data-cs-fade-style"), "1");
  assert.equal(styles[0].getAttribute("data-claude-transient-style"), "fade");
  h.ctrl.dispose();
});

test("stream bursts share one paint across panes and preserve earliest old values", () => {
  const doc=makeDoc(), h=makeController(doc);
  const panes=[buildReply(doc,["甲"]),buildReply(doc,["乙"])];
  for(const {root,nodes:[target]} of panes){
    h.ctrl.syncRoot(root);
    for(let i=0;i<32;i++){
      const oldValue=target.nodeValue;
      target.nodeValue+="字";
      h.ctrl.ingest(root,[{type:"characterData",target,oldValue}]);
    }
  }
  assert.equal(h.scheduled.length,1);
  assert.equal(h.ctrl.snapshot().pendingRoots,2);
  h.paint(1);
  const {stats,pendingRoots}=h.ctrl.snapshot();
  assert.equal(pendingRoots,0);
  assert.equal(stats.mergedEdits,62);
  assert.equal(stats.forwardScans,0);
  assert.equal(stats.graphemes,66);
  assert.equal(h.scheduled.length,1);
  h.ctrl.dispose();
});

test("final edits settle before disconnect and pressure clears queued edits",()=>{
  const doc=makeDoc(), h=makeController(doc);
  const {root,nodes:[target]}=buildReply(doc,["甲"]);
  h.ctrl.syncRoot(root);
  target.nodeValue+="乙";
  h.ctrl.ingest(root,[{type:"characterData",target,oldValue:"甲"}]);
  h.ctrl.clearRoot(root);
  assert.equal(h.ctrl.snapshot().stats.graphemes,2);
  target.nodeValue+="丙";
  h.ctrl.ingest(root,[{type:"characterData",target,oldValue:"甲乙"}]);
  h.ctrl.setBackpressure(2);
  h.ctrl.setBackpressure(1);
  assert.equal(h.ctrl.acceptsEdits(),false);
  assert.equal(h.ctrl.snapshot().pendingRoots,0);
  h.ctrl.setBackpressure(0);
  assert.equal(h.ctrl.acceptsEdits(),true);
  h.ctrl.dispose();
  h.paint(1);
  assert.equal(h.registry.size,0);
});

test("a fragmented burst allocates ranges only for the retained tail",()=>{
  const doc=makeDoc(), h=makeController(doc);
  const {root}=buildReply(doc,["头"]);
  h.ctrl.syncRoot(root);
  const nodes=[];
  for(let i=0;i<800;i++){
    const t=doc.createTextNode("文");
    root.appendChild(t);markConnected(t);nodes.push(t);
  }
  const before=h.ctrl.snapshot().stats.ranges;
  h.ctrl.syncRoot(root,h.now+16);
  const {items,stats}=h.ctrl.snapshot();
  assert.equal(items,320);
  assert.equal(stats.ranges-before,320);
  assert.equal(stats.dropped,481);
  h.paint(1);
  const visible=new Set([...h.registry.values()].flatMap(set=>[...set].map(r=>r.startContainer)));
  assert.deepEqual(visible,new Set(nodes.slice(-320)));
  h.ctrl.dispose();
});

test("paint shares text length reads within one frame and rechecks shortened text", () => {
  const doc = makeDoc(), h = makeController(doc);
  const { root, nodes: [node] } = buildReply(doc, ["abcdefgh"]);
  h.ctrl.syncRoot(root);
  let reads = 0;
  Object.defineProperty(node, "length", { get() { reads++; return node.nodeValue.length; } });
  h.paint(1);
  assert.equal(reads, 1);
  assert.equal(h.ctrl.snapshot().items, 8);
  node.nodeValue = "ab";
  h.paint(1);
  assert.equal(reads, 2);
  assert.equal(h.ctrl.snapshot().items, 2);
  h.ctrl.dispose();
});

test("queued edits preserve the earliest value of each distinct text node", () => {
  const doc = makeDoc(), h = makeController(doc);
  const { root, nodes } = buildReply(doc, ["甲", "乙", "丙"]);
  h.ctrl.syncRoot(root);
  for (let round = 0; round < 2; round++) {
    for (const target of nodes) {
      const oldValue = target.nodeValue;
      target.nodeValue += "字";
      h.ctrl.ingest(root, [{ type: "characterData", target, oldValue }]);
    }
  }
  h.paint(1);
  const { stats } = h.ctrl.snapshot();
  assert.equal(stats.mergedEdits, 3);
  assert.equal(stats.graphemes, 5, "only the two new tail characters should fade");
  assert.equal(stats.invalidations, 0);
  h.ctrl.dispose();
});

test("immutable highlight ranges follow split emoji and release the old range", () => {
  class StaticRange {
    constructor(init) { Object.assign(this, init); Object.freeze(this); }
  }
  const doc = makeDoc(), h = makeController(doc, { StaticRange });
  const { root, nodes: [node] } = buildReply(doc, ["👨"]);
  const ranges = () => [...h.registry.values()].flatMap(set => [...set]);
  h.ctrl.syncRoot(root);
  h.paint(1);
  const [initial] = ranges();
  assert.ok(initial instanceof StaticRange);
  node.nodeValue += "‍👩";
  h.ctrl.syncRoot(root, h.now, node);
  h.paint(1);
  const updated = ranges();
  assert.equal(updated.length, 1);
  assert.notEqual(updated[0], initial);
  assert.equal(updated[0].endOffset, node.nodeValue.length);
  assert.equal(h.ctrl.snapshot().stats.extended, 1);
  h.ctrl.dispose();
  assert.equal(ranges().length, 0);
});

test("a rejected StaticRange falls back once and keeps live ranges usable", () => {
  let attempts = 0;
  class UnsupportedRange {
    constructor() { attempts++; throw new TypeError("unsupported"); }
  }
  const doc = makeDoc(), h = makeController(doc, { StaticRange: UnsupportedRange });
  const { root } = buildReply(doc, ["甲乙丙"]);
  h.ctrl.syncRoot(root);
  h.paint(1);
  assert.equal(attempts, 1);
  const ranges = [...h.registry.values()].flatMap(set => [...set]);
  assert.equal(ranges.length, 3);
  assert.ok(ranges.every(range => typeof range.setStart === "function"));
  h.ctrl.dispose();
});

test("frame load preserves the live tail and bounds new highlight work", () => {
  const doc = makeDoc();
  const {root,nodes} = buildReply(doc, ["测试"]);
  const h = makeController(doc);
  h.ctrl.syncRoot(root,h.now);
  h.paint(1);
  const before = h.ctrl.snapshot();
  assert.ok(before.items > 0);
  h.ctrl.setFrameLoad(2);
  assert.equal(h.ctrl.snapshot().items, before.items);
  assert.equal(h.ctrl.acceptsEdits(), true);
  nodes[0].nodeValue += "持续输出".repeat(100);
  h.ctrl.syncRoot(root,h.now,nodes[0]);
  const heavy = h.ctrl.snapshot();
  assert.ok(heavy.stats.ranges > before.stats.ranges);
  assert.ok(heavy.stats.ranges - before.stats.ranges <= 12);
  h.ctrl.setFrameLoad(0);
  h.paint(24);
  assert.equal(h.ctrl.snapshot().items,0);
  h.ctrl.dispose();
});

test("sustained pressure groups bursts without losing graphemes", async () => {
  const {scenario} = await import("../../tools/bench/stream-fixture.mjs");
  for (const level of [1,2]) {
    const {snap} = scenario(options => {
      const controller = createStreamFadeController(options);
      controller.setFrameLoad(level);
      return controller;
    }, {burst:true});
    assert.equal(snap.stats.graphemes,5700);
    assert.equal(snap.stats.dropped,0);
    assert.ok(snap.stats.ranges <= 3420);
  }
});

test("structural bursts reconcile once at paint and flush on stream end", () => {
  const doc=makeDoc(), h=makeController(doc);
  const {root,nodes}=buildReply(doc,Array(100).fill("历史"));
  h.ctrl.syncRoot(root);
  for(let i=0;i<8;i++) {
    const old=root.children.at(-1);
    old.remove();
    const p=doc.createElement("p");
    p.appendChild(doc.createTextNode("段落"+i));
    root.appendChild(p);
    h.ctrl.ingest(root,[{type:"childList",addedNodes:[p],removedNodes:[old]}]);
  }
  assert.equal(h.scheduled.length,1);
  assert.equal(h.ctrl.snapshot().stats.rebuilds,0);
  h.paint(1);
  assert.equal(h.ctrl.snapshot().stats.rebuilds,1);
  const last=doc.createTextNode("丙");
  root.appendChild(last);
  h.ctrl.ingest(root,[{type:"childList",addedNodes:[last],removedNodes:[]}]);
  h.ctrl.clearRoot(root);
  assert.equal(h.ctrl.snapshot().pendingRoots,0);
  assert.ok(h.ctrl.snapshot().items>0);
  h.paint(30);
  assert.equal(h.ctrl.snapshot().activeRoots,0);
  h.ctrl.dispose();
});

test("a pause between tokens releases the RAF but keeps the same stylesheet", () => {
  const doc=makeDoc(), styles=[];
  doc.head={appendChild:el=>{styles.push(el);markConnected(el)}};
  const h=makeController(doc);
  const {root,nodes:[target]}=buildReply(doc,["甲"]);
  h.ctrl.syncRoot(root);
  h.paint(40);
  assert.equal(h.scheduled.length,0);
  assert.equal(h.ctrl.snapshot().items,0);
  assert.ok(styles[0].isConnected);
  target.nodeValue+="乙";
  h.ctrl.ingest(root,[{type:"characterData",target,oldValue:"甲"}]);
  h.paint(1);
  assert.equal(styles.length,1);
  h.ctrl.clearRoot(root);
  h.paint(40);
  assert.equal(styles[0].isConnected,false);
  assert.equal(h.registry.size,0);
  h.ctrl.dispose();
});

test("highlight rules stay local through final settling and release their marker",()=>{
  assert.ok(!FADE_HIGHLIGHT_CSS.includes(":root::highlight"));
  const doc=makeDoc(), h=makeController(doc);
  const {root}=buildReply(doc,["收尾"]);
  root.removeAttribute=name=>root.attrs.delete(name);
  h.ctrl.syncRoot(root);
  root.removeAttribute("data-streaming");
  h.ctrl.clearRoot(root);
  assert.equal(root.getAttribute("data-cs-fade-end"),"1");
  h.paint(30);
  assert.equal(root.hasAttribute("data-cs-fade-end"),false);
  h.ctrl.dispose();
});

test("token rewrites skip the prose index without dropping mixed edits", () => {
  const doc=makeDoc(),h=makeController(doc);
  const {root,nodes}=buildReply(doc,Array(90).fill("分析"));
  const pre=doc.createElement("pre"), code=doc.createElement("code"), token=doc.createTextNode("a");
  root.appendChild(pre);
  pre.appendChild(code);
  code.appendChild(token);
  markConnected(pre);
  h.ctrl.syncRoot(root);
  const edits=[{type:"childList",target:pre,removedNodes:[doc.createElement("span")],addedNodes:[code]},
    {type:"characterData",target:token,oldValue:""}];
  h.ctrl.ingest(root,edits);
  assert.equal(h.ctrl.snapshot().pendingRoots,0);
  const target=nodes.at(-1),oldValue=target.nodeValue;
  target.nodeValue+="继续";
  h.ctrl.ingest(root,[...edits,{type:"characterData",target,oldValue}]);
  h.paint(1);
  assert.equal(h.ctrl.snapshot().stats.rebuilds,0);
  assert.ok(h.ctrl.snapshot().items>0);
  pre.remove();
  h.ctrl.ingest(root,[{type:"childList",target:root,removedNodes:[pre],addedNodes:[]}]);
  h.paint(2);
  assert.equal(h.ctrl.snapshot().stats.rebuilds,1);
  h.ctrl.dispose();
});

test("settling preserves brightness and permits 120 Hz frames",()=>{
  const doc=makeDoc(),h=makeController(doc),{root}=buildReply(doc,["字"]);
  h.ctrl.syncRoot(root);
  h.paint(5);
  const bucket=()=>[...h.registry].find(([,set])=>set.size)?.[0];
  const prior=bucket();
  h.ctrl.clearRoot(root);
  h.scheduled.shift()();
  assert.equal(bucket(),prior);
  h.now+=1000/120;
  h.scheduled.shift()();
  assert.notEqual(bucket(),prior);
  h.ctrl.dispose();
});

test("after a tool pause the next text starts a fresh cadence",()=>{
  const doc=makeDoc(),h=makeController(doc),{root,nodes}=buildReply(doc,["开始"]);
  h.ctrl.syncRoot(root);
  nodes[0].nodeValue+="字".repeat(100);
  h.ctrl.syncRoot(root,h.now+20,nodes[0]);
  assert.ok(h.ctrl.snapshot().reveal.rate>1000);
  nodes[0].nodeValue+="继续";
  h.ctrl.syncRoot(root,h.now+2020,nodes[0]);
  assert.equal(h.ctrl.snapshot().reveal.rate,0);
  h.ctrl.dispose();
});
