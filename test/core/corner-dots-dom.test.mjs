// End-to-end behaviour of the six-state indicator inside the real feature module:
// the host names an activity, the indicator redirects in place, and no node is
// ever replaced or restarted from frame zero.

import test from "node:test";
import assert from "node:assert/strict";

import initThinking from "../../src/features/thinking.js";
import { DOT_STATE_ORDER, periodOf, poseFor } from "../../src/engine/cornerDots.js";

// --- a compact DOM with just enough selector support ---------------------

const ATTR_OPS = [
  ["$=", (v, w) => v.endsWith(w)],
  ["*=", (v, w) => v.includes(w)],
  ["^=", (v, w) => v.startsWith(w)],
  ["~=", (v, w) => v.split(/\s+/).includes(w)],
  ["=", (v, w) => v === w],
];

function stripQuotes(v) {
  if (v.length > 1 && (v[0] === "'" || v[0] === '"') && v[v.length - 1] === v[0])
    return v.slice(1, -1);
  return v;
}

function parseCompound(text) {
  const out = { tag: null, attrs: [], classes: [], negate: [] };
  let rest = text.trim();
  const notRe = /:not\(([^)]*)\)/;
  let m;
  while ((m = notRe.exec(rest))) {
    out.negate.push(...m[1].split(",").map((s) => s.trim()));
    rest = rest.slice(0, m.index) + rest.slice(m.index + m[0].length);
  }
  const tagMatch = /^[a-zA-Z][\w-]*/.exec(rest);
  if (tagMatch) {
    out.tag = tagMatch[0].toLowerCase();
    rest = rest.slice(tagMatch[0].length);
  }
  const tokenRe = /\[\s*([\w-]+)\s*(?:([$*^~]?=)\s*("[^"]*"|'[^']*'|[^\]]*))?\s*\]|\.([\w-]+)/g;
  let t;
  while ((t = tokenRe.exec(rest))) {
    if (t[4] !== undefined) out.classes.push(t[4]);
    else if (t[1]) out.attrs.push({ name: t[1], op: t[2] || null, value: t[2] ? stripQuotes(t[3].trim()) : null });
  }
  return out;
}

function matchCompound(node, compound) {
  if (compound.tag && node.tagName.toLowerCase() !== compound.tag) return false;
  for (const cls of compound.classes) {
    if (!String(node.className || "").split(/\s+/).includes(cls)) return false;
  }
  for (const attr of compound.attrs) {
    // The mock keeps `className` as a property, the real DOM reflects it to the
    // `class` attribute; both must answer attribute selectors.
    const value = attr.name === "class" ? String(node.className || "") : node.getAttribute(attr.name);
    if (value === null) return false;
    if (!attr.op) continue;
    const op = ATTR_OPS.find(([token]) => token === attr.op);
    if (!op || !op[1](value, attr.value)) return false;
  }
  for (const neg of compound.negate) {
    if (matchCompound(node, parseCompound(neg))) return false;
  }
  return true;
}

function matchesSelector(node, selector) {
  const groups = String(selector).split(",");
  for (const group of groups) {
    const text = group.trim();
    if (!text) continue;
    // Only the leading compound matters for the selectors used here; the rest of
    // the path is handled by closest()/querySelector walk.
    const firstDescendant = text.search(/\s|>/);
    if (firstDescendant > -1) {
      if (!matchCompound(node, parseCompound(text.slice(0, firstDescendant)))) continue;
    } else if (!matchCompound(node, parseCompound(text))) continue;
    return true;
  }
  return false;
}

function walk(node, visit) {
  for (const child of node.children) {
    if (visit(child) === false) continue;
    walk(child, visit);
  }
}

class Node {
  constructor(tag, doc) {
    this.tagName = String(tag).toUpperCase();
    this.className = "";
    this.children = [];
    this.attrs = new Map();
    this.parentElement = null;
    this.ownerDocument = doc;
    this.style = { setProperty() {}, removeProperty() {} };
    this.detached = false;
  }
  get isConnected() {
    if (this.detached) return false;
    let cur = this;
    while (cur.parentElement) cur = cur.parentElement;
    return cur === this.ownerDocument.documentElement || cur === this.ownerDocument.body;
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  appendChild(child) { child.parentElement = this; this.children.push(child); return child; }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((c) => c !== this); this.parentElement = null; this.detached = true; }
  matches(sel) { return matchesSelector(this, sel); }
  querySelectorAll(sel) { const out = []; walk(this, (n) => { if (matchesSelector(n, sel)) out.push(n); }); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { let cur = this; while (cur) { if (matchesSelector(cur, sel)) return cur; cur = cur.parentElement; } return null; }
  get firstChild() { return this.children[0] || null; }
  get firstElementChild() { return this.children[0] || null; }
  get previousElementSibling() {
    if (!this.parentElement) return null;
    const kids = this.parentElement.children;
    const i = kids.indexOf(this);
    return i > 0 ? kids[i - 1] : null;
  }
}

function buildEnv() {
  const rafQueue = [];
  const doc = {
    visibilityState: "visible",
    createElement: (tag) => new Node(tag, doc),
    createElementNS: (ns, tag) => new Node(tag, doc),
    addEventListener() {},
    removeEventListener() {},
  };
  doc.documentElement = new Node("html", doc);
  doc.body = new Node("body", doc);
  doc.documentElement.appendChild(doc.body);
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  doc.querySelectorAll = (sel) => doc.body.querySelectorAll(sel);

  const observers = [];
  const env = {
    document: doc,
    performance: { now: () => 0 },
    requestAnimationFrame: (cb) => { rafQueue.push(cb); return rafQueue.length; },
    cancelAnimationFrame: () => {},
  };
  env.MutationObserver = class {
    constructor(cb) { this.callback = cb; observers.push(this); }
    observe() {}
    disconnect() {}
    emit(records) { this.callback(records); }
  };
  return { doc, env, rafQueue, observers };
}

// A running host row: the activity button carries
// `data-process-activity`, and the icon seat lives inside `_runningContent`.
function mountRunningSeat(ctx, activity) {
  const { doc } = ctx;
  const conv = doc.createElement("div");
  conv.setAttribute("data-conversation-session", "s1");
  doc.body.appendChild(conv);
  const row = doc.createElement("div");
  row.setAttribute("data-chat-running", "true");
  conv.appendChild(row);
  const content = doc.createElement("div");
  content.className = "x_runningContent";
  row.appendChild(content);
  const btn = doc.createElement("button");
  btn.setAttribute("data-process-activity", activity);
  row.appendChild(btn);
  const icon = doc.createElement("span");
  icon.className = "x_runningIcon";
  icon.setAttribute("aria-hidden", "true");
  content.appendChild(icon);
  return { conv, row, content, btn, icon, seat: content };
}

function pump(ctx, frames = 1, step = 16) {
  for (let i = 0; i < frames; i++) {
    const cb = ctx.rafQueue.shift();
    if (!cb) return false;
    ctx.time += step;
    ctx.env.performance.now = () => ctx.time;
    cb(ctx.time);
  }
  return true;
}

function dotsOf(span) {
  const svg = span.querySelector("svg");
  return svg.querySelectorAll("ellipse");
}

test("running seat picks the state the host names, per activity", () => {
  for (const [activity, expected] of [
    ["thinking", "think"],
    ["search", "search"],
    ["write", "write"],
    ["read", "read"],
    ["code", "code"],
    ["subagents", "think"],
  ]) {
    const ctx = { ...buildEnv(), time: 0 };
    const seat = mountRunningSeat(ctx, activity);
    const dispose = initThinking({}, { MUTATION_CHILD: 1, MUTATION_ATTR: 2 }, {})({
      env: ctx.env,
      cse: null,
      domBus: null,
      media: null,
    });
    const span = seat.seat.querySelector(".cs-thinking");
    assert.ok(span, `${activity}: indicator missing`);
    const dots = dotsOf(span);
    assert.equal(dots.length, 4, `${activity}: four dot slots (4th active in code)`);
    assert.equal(span.getAttribute("data-cs-corner-state"), expected, `${activity}: state`);
    // The mount frame is still the neutral think pose; the redirect is blended.
    const want = poseFor("think", 0);
    for (let i = 0; i < 3; i++) {
      assert.equal(dotValue(dots[i],"cx"), want[i].cx.toFixed(2), `${activity} dot ${i} x`);
    }
    // Once the blend window is over the indicator rides the mapped curve.
    pump(ctx, 22);
    const curve = poseFor(expected, (ctx.time / 1000 / periodOf(expected)) % 1);
    const rendered = dotsOf(span).slice(0, curve.length).map((d) => Number(dotValue(d,"cx")));
    assert.ok(
      rendered.every((x, i) => Math.abs(x - curve[i].cx) < 8),
      `${activity}: expected ${expected} curve, got ${rendered}`,
    );
    if (expected === "code") {
      assert.ok(Number(dotValue(dotsOf(span)[3],"rx")) > 3, "code activates 4th dot");
    } else {
      assert.equal(dotValue(dotsOf(span)[3],"rx"), "0.00", `${expected} hides 4th dot`);
    }
    const keys = dots.map((d) => d);
    pump(ctx, 3);
    assert.deepEqual(dotsOf(seat.seat.querySelector(".cs-thinking")), keys, "nodes must be reused");
    dispose();
  }
});

test("activity change redirects the same nodes without replaying frame zero", () => {
  const ctx = { ...buildEnv(), time: 0 };
  const seat = mountRunningSeat(ctx, "search");
  const dispose = initThinking({}, { MUTATION_CHILD: 1, MUTATION_ATTR: 2 }, {})({
    env: ctx.env,
    cse: null,
    domBus: null,
    media: null,
  });
  pump(ctx, 12);
  const span = seat.seat.querySelector(".cs-thinking");
  const dots = dotsOf(span);
  const beforeCx = dots.map((d) => Number(dotValue(d,"cx")));
  const beforeNodes = [...dots];

  // The host switches the tool: search -> write.
  seat.btn.setAttribute("data-process-activity", "write");
  const observer = ctx.observers[0];
  observer.emit([
    { type: "attributes", attributeName: "data-process-activity", target: seat.btn },
  ]);
  const afterNodes = dotsOf(seat.seat.querySelector(".cs-thinking"));
  assert.deepEqual(afterNodes, beforeNodes, "a state change must not rebuild the dots");

  // The first post-switch frame must be continuous with the last one: the new
  // curve starts blended, not snapped to its phase-0 pose.
  const writePhase0 = poseFor("write", 0);
  const jumped = afterNodes
    .slice(0, writePhase0.length)
    .every((d, i) => Math.abs(Number(dotValue(d,"cx")) - writePhase0[i].cx) < 0.01);
  assert.equal(jumped, false, "the indicator must not snap to the new curve");

  pump(ctx, 1);
  const afterCx = afterNodes.map((d) => Number(dotValue(d,"cx")));
  const step = Math.max(...afterCx.map((cx, i) => Math.abs(cx - beforeCx[i])));
  assert.ok(step < 4.2, `one frame moved ${step}px, which is a jump`);

  // After the blend window the indicator must be riding the new curve.
  pump(ctx, 24);
  const settled = afterNodes.map((d) => Number(dotValue(d,"cx")));
  const onWrite = poseFor("write", 0.2);
  assert.ok(
    Math.abs(settled[0] - onWrite[0].cx) < 6,
    `expected the write curve, got ${settled[0]}`,
  );
  dispose();
});

test("every state is reachable from a real host activity string", () => {
  const reachable = new Set();
  for (const activity of ["thinking", "search", "write", "read", "code"]) {
    const ctx = { ...buildEnv(), time: 0 };
    const seat = mountRunningSeat(ctx, activity);
    const dispose = initThinking({}, { MUTATION_CHILD: 1, MUTATION_ATTR: 2 }, {})({
      env: ctx.env, cse: null, domBus: null, media: null,
    });
    const span = seat.seat.querySelector(".cs-thinking");
    reachable.add(span.getAttribute("data-cs-corner-state") || "none");
    dispose();
  }
  assert.deepEqual([...reachable].sort(), ["code", "read", "search", "think", "write"]);
  // Six states exist; the sixth (`default`) is the honest fallback when motion is
  // gated, and is covered by the pure-state suite.
  assert.equal(DOT_STATE_ORDER.length, 6);
});

test("a closed gate parks the indicator without destroying it", () => {
  const ctx = { ...buildEnv(), time: 0 };
  const seat = mountRunningSeat(ctx, "code");
  const dispose = initThinking({}, { MUTATION_CHILD: 1, MUTATION_ATTR: 2 }, {})({
    env: ctx.env, cse: null, domBus: null, media: null,
  });
  const span = seat.seat.querySelector(".cs-thinking");
  assert.ok(span);
  ctx.doc.documentElement.setAttribute("data-claude-cse-motion-policy", "quiet");
  pump(ctx, 2);
  assert.ok(span.isConnected, "the parked indicator must stay mounted");
  assert.equal(dotsOf(span).length, 4);
  dispose();
  assert.equal(span.isConnected, false, "dispose must release the nodes");
});

test("real DSH sibling [data-step-process] and streaming response drive all six states", () => {
  const ctx = { ...buildEnv(), time: 0 };
  const { doc } = ctx;
  const conv = doc.createElement("div");
  conv.setAttribute("data-conversation-session", "s2");
  doc.body.appendChild(conv);

  const procRow = doc.createElement("div");
  procRow.setAttribute("data-step-process", "true");
  const procBtn = doc.createElement("button");
  procBtn.setAttribute("data-process-activity", "search");
  const shimmer = doc.createElement("span");
  shimmer.setAttribute("data-shimmer", "true");
  const procIcon = doc.createElement("span");
  procIcon.setAttribute("data-step-process-icon", "true");
  procBtn.appendChild(procIcon);
  procBtn.appendChild(shimmer);
  procRow.appendChild(procBtn);
  conv.appendChild(procRow);

  const respRow = doc.createElement("div");
  respRow.setAttribute("data-chat-flow-kind", "assistant-step");
  respRow.setAttribute("data-chat-group-part", "response");
  conv.appendChild(respRow);

  const runRow = doc.createElement("div");
  runRow.setAttribute("data-chat-running", "true");
  const content = doc.createElement("div");
  content.className = "x_runningContent";
  const runIcon = doc.createElement("span");
  runIcon.className = "x_runningIcon";
  runIcon.setAttribute("aria-hidden", "true");
  content.appendChild(runIcon);
  runRow.appendChild(content);
  conv.appendChild(runRow);

  const dispose = initThinking({}, { MUTATION_CHILD: 1, MUTATION_ATTR: 2 }, {})({
    env: ctx.env,
    cse: null,
    domBus: null,
    media: null,
  });
  const span = content.querySelector(".cs-thinking");
  const observer = ctx.observers[0];
  assert.equal(span.getAttribute("data-cs-corner-state"), "search", "reads sibling process search");

  // Switch sibling activity: search -> read -> code -> thinking
  for (const [act, state] of [
    ["read", "read"],
    ["commands", "code"],
    ["thinking", "think"],
  ]) {
    procBtn.setAttribute("data-process-activity", act);
    observer.emit([{ type: "attributes", attributeName: "data-process-activity", target: procBtn }]);
    assert.equal(span.getAttribute("data-cs-corner-state"), state, `sibling ${act} -> ${state}`);
  }

  // Process finishes (shimmer=false), response starts streaming -> write
  shimmer.setAttribute("data-shimmer", "false");
  respRow.setAttribute("data-claude-tail", "live");
  observer.emit([
    { type: "attributes", attributeName: "data-shimmer", target: shimmer },
    { type: "attributes", attributeName: "data-claude-tail", target: respRow },
  ]);
  assert.equal(span.getAttribute("data-cs-corner-state"), "write", "streaming response -> write");

  // Response tail clears while still running -> default
  respRow.removeAttribute("data-claude-tail");
  observer.emit([{ type: "attributes", attributeName: "data-claude-tail", target: respRow }]);
  assert.equal(span.getAttribute("data-cs-corner-state"), "default", "waiting -> default");

  dispose();
});
test("process body churn is isolated from activity and step replacement", () => {
  const ctx=buildEnv(), {doc}=ctx;
  const {conv,btn}=mountRunningSeat(ctx,"thinking");
  let filter;
  const dispose=initThinking({}, {MUTATION_CHILD:1,MUTATION_ATTR:2})({
    env:ctx.env,domBus:{subscribe(fn){filter=fn;return ()=>{};}}
  });
  const step=doc.createElement("section"),body=doc.createElement("div");
  step.setAttribute("data-step-process","");
  body.setAttribute("data-step-process-body","");
  conv.appendChild(step);
  step.appendChild(body);
  const paragraph=doc.createElement("p");
  paragraph.nodeType=1;
  paragraph.contains=()=>false;
  paragraph.appendChild(doc.createElement("b"));
  const record={type:"childList",target:body,addedNodes:[],removedNodes:[paragraph]};
  assert.equal(filter(record),false);
  assert.equal(filter({...record,target:step}),true);
  step.nodeType=1;
  assert.equal(filter({...record,target:conv,removedNodes:[step]}),true);
  assert.equal(filter({type:"attributes",attributeName:"data-process-activity",target:btn}),true);
  dispose();
});

function dotValue(dot, axis) {
  const matrix = dot.getAttribute("transform").slice(7,-1).split(" ");
  assert.equal(matrix.length,6);
  assert.equal(dot.getAttribute("rx"),"1");
  return matrix[axis==="cx" ? 4 : 0];
}
