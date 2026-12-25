import test from "node:test";
import assert from "node:assert/strict";
import initThinking from "../../src/features/thinking.js";

// A stand-in DOM that counts attribute writes. These tests are about the cost of
// a frame, not the markup: what matters is how many attribute writes a tick
// performs and how many ticks run.
class Node {
  constructor(tag) {
    this.tagName = tag;
    this.attrs = new Map();
    this.children = [];
    this.parentElement = null;
    this.isConnected = true;
    this.className = "";
    this.writes = 0;
  }
  setAttribute(name, value) {
    this.writes++;
    this.attrs.set(name, String(value));
  }
  getAttribute(name) {
    return this.attrs.has(name) ? this.attrs.get(name) : null;
  }
  removeAttribute(name) {
    this.attrs.delete(name);
  }
  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }
  remove() {
    if (this.parentElement)
      this.parentElement.children = this.parentElement.children.filter(
        (c) => c !== this,
      );
    this.parentElement = null;
    this.isConnected = false;
  }
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  matches() {
    return false;
  }
  closest() {
    return null;
  }
}

function harness(pressure = 0) {
  const doc = {
    visibilityState: "visible",
    documentElement: new Node("html"),
    createElement: (tag) => new Node(tag),
    createElementNS: (_ns, tag) => new Node(tag),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
  };
  const tail = new Node("p");
  tail.setAttribute("data-claude-tail", "live");
  doc.querySelectorAll = () => [tail];
  const queue = [];
  let level = pressure;
  const cse = {
    schedule: (fn) => (queue.push(fn), queue.length),
    cancel: () => {},
    motion: {
      pressure: () => level,
      allowDecoration: () => true,
      blocked: () => false,
    },
  };
  initThinking(null, cse, null)({
    env: {
      document: doc,
      performance: { now: () => 0 },
      requestAnimationFrame: (fn) => (queue.push(fn), queue.length),
      cancelAnimationFrame: () => {},
      // Timers join the same queue so frames can be driven deterministically.
      setTimeout: (fn) => (queue.push(fn), queue.length),
      clearTimeout: () => {},
    },
    cse,
  });
  return { tail, queue, setPressure: (value) => (level = value) };
}

function dotWrites(tail) {
  const span = tail.children.find((child) => child.className === "cs-thinking");
  return span.children[0].children.reduce((sum, dot) => sum + dot.writes, 0);
}

// One frame per timestamp: the loop reschedules itself, so draining the whole
// queue would never terminate.
function frame(queue, seconds) {
  const tick = queue.shift();
  if (tick) tick(seconds * 1000);
}

test("a frame only writes the attributes that moved", () => {
  const { tail, queue } = harness();
  // Four seconds of animation. Before the write cache every frame rewrote all
  // twelve attributes (1,455 writes for this drive); now a dot whose rounded
  // position did not change is left alone, and the ceiling keeps it that way.
  for (let i = 0; i < 240; i++) frame(queue, i / 60);
  const writes = dotWrites(tail);
  assert.ok(writes > 0, "the indicator was drawn");
  assert.ok(writes <= 900, `${writes} writes for four seconds, ceiling 900`);
});

test("a moving indicator keeps redrawing", () => {
  const { tail, queue } = harness();
  for (let i = 0; i < 30; i++) frame(queue, i / 30);
  const before = dotWrites(tail);
  assert.ok(before > 0);
  for (let i = 0; i < 30; i++) frame(queue, 1 + i / 30);
  assert.ok(dotWrites(tail) > before, "motion keeps drawing frames");
});

test("severe pressure halves the update rate", () => {
  const normal = harness();
  for (let i = 0; i < 120; i++) frame(normal.queue, i / 60);
  const normalWrites = dotWrites(normal.tail);

  const loaded = harness(2);
  for (let i = 0; i < 120; i++) frame(loaded.queue, i / 60);
  const loadedWrites = dotWrites(loaded.tail);

  assert.ok(loadedWrites > 0, "the indicator still animates under load");
  // Half the steps means half the attribute traffic for the same wall time.
  // Measured 362 against 697: half the steps, and each step still moves the
  // dots twice as far, so the traffic roughly halves instead of vanishing.
  assert.ok(
    loadedWrites < normalWrites * 0.7,
    `${loadedWrites} writes under load vs ${normalWrites} normally`,
  );
});
