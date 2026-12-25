// Ownership rules the whole suite leans on: what a scope releases, in which
// order, what happens to work that arrives after the owner is gone, and what a
// disposed stream controller is still allowed to touch.
//
// These are the cases a leak hides in — a cleanup that registers more work, a
// listener that outlives its scope, a frame task that fires after dispose —
// so each one is asserted rather than assumed.

import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

import initResources from "../../src/engine/resources.js";
import { makeDoc, buildReply } from "../../tools/bench/stream-fixture.mjs";

const { createResourceCore } = initResources();

function makeTarget() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    count() {
      let n = 0;
      for (const set of listeners.values()) n += set.size;
      return n;
    },
  };
}

class FakeObserver {
  constructor(callback) {
    this.callback = callback;
    this.observing = false;
    FakeObserver.live += 1;
  }
  observe() {
    this.observing = true;
  }
  disconnect() {
    if (this.observing) FakeObserver.live -= 1;
    this.observing = false;
  }
  takeRecords() {
    return [];
  }
}
FakeObserver.live = 0;

test("a scope releases its own resources in reverse order, once", () => {
  const core = createResourceCore();
  const scope = core.scope();
  const order = [];
  scope.own(() => order.push("first"));
  scope.own(() => order.push("second"));
  scope.own(() => order.push("third"));
  assert.equal(scope.size, 3);
  scope.dispose();
  assert.deepEqual(order, ["third", "second", "first"]);
  assert.equal(scope.size, 0);
  scope.dispose();
  assert.deepEqual(order, ["third", "second", "first"], "a second dispose releases nothing again");
});

test("a cleanup that throws does not stop the rest, and the failure is reported", () => {
  const errors = [];
  const core = createResourceCore((e) => errors.push(e));
  const scope = core.scope();
  const done = [];
  scope.own(() => done.push("a"));
  scope.own(() => {
    throw new Error("cleanup failed");
  });
  scope.own(() => done.push("c"));
  scope.dispose();
  assert.deepEqual(done, ["c", "a"]);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /cleanup failed/);
});

test("work registered while a scope is disposing is released at once", () => {
  const core = createResourceCore();
  const scope = core.scope();
  const late = [];
  scope.own(() => {
    scope.own(() => late.push("released"));
  });
  scope.dispose();
  assert.deepEqual(late, ["released"], "a cleanup that registers more work must not leave it behind");
  assert.equal(scope.size, 0);
});

test("a listener registered after dispose is never attached", () => {
  const core = createResourceCore();
  const scope = core.scope();
  const target = makeTarget();
  scope.dispose();
  const release = scope.listen(target, "click", () => {});
  assert.equal(target.count(), 0);
  release();
  assert.equal(target.count(), 0);
});

test("a listener is detached by its scope, by its own release, and by an abort signal", () => {
  const core = createResourceCore();
  const scope = core.scope();
  const target = makeTarget();
  const seen = [];
  const off = scope.listen(target, "click", (e) => seen.push(e));
  assert.equal(target.count(), 1);
  off();
  assert.equal(target.count(), 0);

  const controller = new AbortController();
  scope.listen(target, "keydown", () => {}, { signal: controller.signal });
  assert.equal(target.count(), 1);
  controller.abort();
  assert.equal(target.count(), 0);

  const aborted = new AbortController();
  aborted.abort();
  scope.listen(target, "keyup", () => {}, { signal: aborted.signal });
  assert.equal(target.count(), 0, "an already aborted signal must not attach a listener");
});

test("a once listener is released before it runs, so it cannot fire twice", () => {
  const core = createResourceCore();
  const scope = core.scope();
  const target = makeTarget();
  const seen = [];
  scope.listen(target, "click", () => seen.push("hit"), { once: true });
  const fn = [...target.listeners.get("click")][0];
  fn({ type: "click" });
  fn({ type: "click" });
  assert.deepEqual(seen, ["hit"]);
  assert.equal(target.count(), 0);
});

test("an observer registered after dispose is not created, and an existing one is disconnected", () => {
  const core = createResourceCore();
  const scope = core.scope();
  const before = FakeObserver.live;
  const observer = scope.observer(FakeObserver, () => {});
  observer.observe({});
  assert.equal(FakeObserver.live, before + 1);
  scope.dispose();
  assert.equal(FakeObserver.live, before);
  assert.equal(scope.observer(FakeObserver, () => {}), null);
  assert.equal(FakeObserver.live, before);
});

test("a transaction rolls back everything it installed when the install throws", () => {
  const core = createResourceCore();
  const order = [];
  assert.throws(() => {
    core.transaction(() => {
      const scope = core.scope();
      scope.own(() => order.push("one"));
      scope.own(() => order.push("two"));
      throw new Error("install failed");
    });
  }, /install failed/);
  assert.deepEqual(order, ["two", "one"]);
  assert.deepEqual(core.snapshot(), { scopes: 0, resources: 0 });
});

test("stopping the core disposes every scope, and scopes created while stopped are born disposed", () => {
  const core = createResourceCore();
  const a = core.scope();
  const b = core.scope();
  const released = [];
  a.own(() => released.push("a"));
  b.own(() => released.push("b"));
  assert.deepEqual(core.snapshot(), { scopes: 2, resources: 2 });

  core.stop();
  assert.deepEqual(released.sort(), ["a", "b"]);
  assert.deepEqual(core.snapshot(), { scopes: 0, resources: 0 });

  const late = core.scope();
  const never = [];
  late.own(() => never.push("late"));
  assert.deepEqual(never, ["late"], "a scope created while stopped releases immediately");
  assert.deepEqual(core.snapshot(), { scopes: 0, resources: 0 });

  core.start();
  const revived = core.scope();
  const kept = [];
  revived.own(() => kept.push("kept"));
  assert.deepEqual(kept, []);
  assert.deepEqual(core.snapshot(), { scopes: 1, resources: 1 });
  core.stop();
  assert.deepEqual(kept, ["kept"]);
});

// --- the stream fade controller -------------------------------------------------

async function loadController() {
  const mod = await import(
    pathToFileURL(path.resolve(import.meta.dirname, "../../src/engine/streamFade.js")).href
  );
  return mod.createStreamFadeController;
}

function harness(createController, doc, registry) {
  let now = 1000;
  const scheduled = [];
  const controller = createController({
    env: {
      document: doc,
      CSS: { highlights: registry },
      Highlight: class extends Set {},
      performance: { now: () => now },
    },
    cse: {
      schedule: (fn) => {
        scheduled.push(fn);
        return scheduled.length;
      },
      cancel: () => {},
    },
    studio: { blocked: () => false, speed: () => 1 },
    media: { matches: () => false },
  });
  return {
    controller,
    scheduled,
    registry,
    sync(root, hint) {
      now += 16;
      controller.syncRoot(root, now, hint);
    },
    drain() {
      const fn = scheduled.shift();
      if (fn) fn();
    },
  };
}

test("a disposed controller stays inert when a frame task or a late sync arrives", async () => {
  const createController = await loadController();
  const doc = makeDoc();
  const { root, tails } = buildReply(doc, 3, 40);
  const registry = new Map();
  const h = harness(createController, doc, registry);

  h.sync(root);
  tails[2].nodeValue += "新增的文字";
  h.sync(root, tails[2]);
  assert.ok(h.scheduled.length > 0, "a paint is pending");
  assert.ok(registry.size > 0, "the buckets are registered while the reveal runs");

  h.controller.dispose();
  assert.equal(registry.size, 0, "dispose releases every bucket");
  assert.equal(h.controller.snapshot().disposed, true);

  // The scheduler can still hand over a task it had already accepted.
  const pending = h.scheduled.splice(0);
  for (const fn of pending) fn();
  assert.equal(registry.size, 0, "a paint after dispose must not re-register the buckets");

  // A record delivered after the driver disconnected its observer.
  tails[2].nodeValue += "更晚的文字";
  h.sync(root, tails[2]);
  assert.equal(h.controller.snapshot().activeRoots, 0, "a sync after dispose owns nothing");
  assert.equal(registry.size, 0);

  h.controller.dispose();
  assert.equal(registry.size, 0, "a second dispose is harmless");
});

test("a root that left the document is released by the next sync of another root", async () => {
  const createController = await loadController();
  const doc = makeDoc();
  const first = buildReply(doc, 3, 40);
  const second = buildReply(doc, 3, 40);
  const registry = new Map();
  const h = harness(createController, doc, registry);

  h.sync(first.root);
  first.tails[2].nodeValue += "第一段的文字";
  h.sync(first.root, first.tails[2]);
  assert.equal(h.controller.snapshot().activeRoots, 1);

  // The pane is torn down: nothing calls clearRoot, the controller has no paint
  // pending, and the driver may be busy with the other pane.
  first.root.isConnected = false;
  for (const child of first.root.children) child.isConnected = false;

  h.sync(second.root);
  assert.equal(
    h.controller.snapshot().activeRoots,
    1,
    "the detached root must not keep its index, its ranges and its text nodes",
  );

  let ranges = 0;
  for (const highlight of registry.values()) ranges += highlight.size;
  assert.ok(ranges >= 0);
  h.controller.dispose();
  assert.equal(registry.size, 0);
});

// --- degradation against the host ---------------------------------------------

test("a feature whose anchor never appears releases everything it installed", async () => {
  const { createContractCore } = (await import(
    pathToFileURL(path.resolve(import.meta.dirname, "../../src/engine/contracts.js")).href
  )).default();
  const core = createResourceCore();
  const released = [];
  const target = makeTarget();
  const scope = core.scope();
  scope.own(() => released.push("stylesheet"));
  scope.listen(target, "click", () => {});
  const observers = [];
  const deadlines = [];
  const env = {
    document: { querySelector: () => null },
    MutationObserver: class {
      constructor(callback) {
        this.callback = callback;
        observers.push(this);
      }
      observe() {
        this.active = true;
      }
      disconnect() {
        this.active = false;
      }
    },
    setTimeout: (fn) => {
      deadlines.push(fn);
      return { unref() {} };
    },
    clearTimeout() {},
    console: { warn() {} },
  };
  const contracts = createContractCore({ env, timeoutMs: 10 });
  contracts.declare("feature", { anchors: [{ id: "slot", selector: ".slot" }] });
  contracts.require("feature", { onMissing: () => scope.dispose() });

  assert.equal(contracts.status()[0].state, "pending");
  assert.equal(core.snapshot().scopes, 1);
  assert.equal(target.count(), 1);
  assert.equal(observers.filter((observer) => observer.active).length, 1);

  for (const fn of deadlines.splice(0)) fn();

  assert.deepEqual(released, ["stylesheet"]);
  assert.equal(core.snapshot().scopes, 0, "the degraded feature keeps nothing installed");
  assert.equal(target.count(), 0, "its listeners are detached too");
  assert.equal(contracts.status()[0].state, "degraded");
  assert.equal(contracts.watching(), 0);
  assert.equal(observers.filter((observer) => observer.active).length, 0);
});

test("a subscriber that throws does not stop the batch for the others", async () => {
  const { createDispatcher } = await import(
    pathToFileURL(path.resolve(import.meta.dirname, "../../src/engine/mutations.js")).href
  );
  const metrics = {
    domBatches: 0,
    domRecords: 0,
    domErrors: 0,
    domFilterCalls: 0,
    domDeliveries: 0,
  };
  const reported = [];
  const dispatch = createDispatcher(
    metrics,
    () => true,
    () => 1,
    (error) => reported.push(error),
  );
  const seen = [];
  const subscriptions = new Set([
    {
      filter: () => true,
      callback: () => {
        throw new Error("subscriber failed");
      },
    },
    { filter: () => true, callback: (records) => seen.push(records.length) },
  ]);
  dispatch(
    [{ type: "childList" }, { type: "childList" }],
    subscriptions,
    () => true,
    [...subscriptions],
    0,
  );
  assert.deepEqual(seen, [2], "the healthy subscriber still receives the whole batch");
  assert.equal(metrics.domErrors, 1);
  assert.equal(reported.length, 1);
  assert.match(reported[0].message, /subscriber failed/);
});

// --- module switches ----------------------------------------------------------

test("a module switched off and on again leaves nothing behind", async () => {
  const { createToggleStore } = (await import(
    pathToFileURL(path.resolve(import.meta.dirname, "../../src/engine/toggles.js")).href
  )).default();
  const storage = new Map();
  const toggles = createToggleStore({
    env: {
      localStorage: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, String(value)),
      },
    },
    defaults: { feature: true },
  });
  const core = createResourceCore();
  const target = makeTarget();
  const styles = new Set();
  const timers = new Set();
  const install = () => {
    const scope = core.scope();
    scope.listen(target, "click", () => {});
    scope.observer(FakeObserver, () => {}).observe({});
    const node = { remove: () => styles.delete(node) };
    styles.add(node);
    scope.own(() => node.remove());
    const timer = { id: styles.size + timers.size };
    timers.add(timer);
    scope.own(() => timers.delete(timer));
    return () => scope.dispose();
  };
  let dispose = null;
  const apply = (on) => {
    if (dispose) {
      dispose();
      dispose = null;
    }
    if (on) dispose = install();
  };
  apply(toggles.is("feature"));
  const off = toggles.subscribe((state) => apply(state.feature !== false));

  const baseline = {
    listeners: target.count(),
    observers: FakeObserver.live,
    styles: styles.size,
    timers: timers.size,
    scopes: core.snapshot().scopes,
  };
  assert.deepEqual(baseline, { listeners: 1, observers: 1, styles: 1, timers: 1, scopes: 1 });

  for (let i = 0; i < 50; i++) {
    toggles.set("feature", false);
    assert.equal(core.snapshot().scopes, 0, "off means uninstalled, not paused");
    toggles.set("feature", true);
  }
  assert.deepEqual(
    {
      listeners: target.count(),
      observers: FakeObserver.live,
      styles: styles.size,
      timers: timers.size,
      scopes: core.snapshot().scopes,
    },
    baseline,
    "fifty cycles must not accumulate a single listener, observer, style or timer",
  );

  toggles.set("feature", false);
  assert.equal(target.count(), 0);
  assert.equal(FakeObserver.live, 0);
  assert.equal(styles.size, 0);
  assert.equal(timers.size, 0);
  assert.deepEqual(core.snapshot(), { scopes: 0, resources: 0 });
  off();
});

test("a decoration that is switched off takes its marks with it", async () => {
  const { MUTATION_CHILD, MUTATION_ATTR, MUTATION_CHAR } = await import(
    pathToFileURL(path.resolve(import.meta.dirname, "../../src/engine/mutations.js")).href
  );
  const initPermissionGlow = (await import(
    pathToFileURL(path.resolve(import.meta.dirname, "../../src/features/permissionGlow.js")).href
  )).default;
  const initSoftEdges = (await import(
    pathToFileURL(path.resolve(import.meta.dirname, "../../src/features/softEdges.js")).href
  )).default;
  const element = (attributes) => {
    const attrs = new Map(Object.entries(attributes));
    return {
      attributes: attrs,
      hasAttribute: (name) => attrs.has(name),
      getAttribute: (name) => attrs.get(name) ?? null,
      setAttribute: (name, value) => attrs.set(name, String(value)),
      removeAttribute: (name) => attrs.delete(name),
      matches: () => false,
      closest: () => null,
      querySelectorAll: () => [],
      querySelector: () => null,
    };
  };
  const marked = element({
    "data-claude-perm": "danger",
    "data-claude-perm-bleed": "",
    "data-claude-soft": "1",
    "data-claude-soft-focus": "2",
  });
  const doc = {
    querySelectorAll: (selector) =>
      marked.attributes.size &&
      selector
        .split(",")
        .map((part) => part.trim().match(/^\[([\w-]+)\]$/))
        .filter(Boolean)
        .some(([, name]) => marked.hasAttribute(name))
        ? [marked]
        : [],
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {},
  };
  const env = { document: doc, getComputedStyle: () => ({}) };
  const domBus = { subscribe: () => () => {} };
  const cse = { schedule: () => 0, cancel() {} };

  const glow = initPermissionGlow({ MUTATION_CHILD, MUTATION_CHAR })({
    env,
    domBus,
    cse,
  });
  const edges = initSoftEdges({ MUTATION_CHILD, MUTATION_ATTR })({
    env,
    domBus,
    cse,
  });
  glow();
  edges();
  assert.equal(marked.hasAttribute("data-claude-perm"), false);
  assert.equal(marked.hasAttribute("data-claude-perm-bleed"), false);
  assert.equal(marked.hasAttribute("data-claude-soft"), false);
  assert.equal(marked.hasAttribute("data-claude-soft-focus"), false);
  assert.equal(marked.attributes.size, 0, "nothing this suite wrote is left on the host");
});
