import test from "node:test";
import assert from "node:assert/strict";
import { bindThemeOrder } from "../../src/engine/themeOrder.js";
import { createFadeBridge } from "../../src/engine/fadeBridge.js";
import { committed } from "../../src/engine/streamCommits.js";

function observers() {
  const active = new Map();
  class Observer {
    records = [];
    constructor(callback) {
      this.deliver = callback;
    }
    observe(target, options) {
      this.options = options;
      this.target = target;
      active.set(target, this);
    }
    takeRecords() {
      return this.records.splice(0);
    }
    disconnect() {
      active.delete(this.target);
    }
  }
  return { Observer, active };
}

test("nested reasoning streams consume each DOM mutation once at commit, with independent async updates", () => {
  const { Observer, active } = observers();
  const row = {},
    pane = {},
    other = {};
  let live = true,
    current = pane;
  const stream = {
    isStreaming: () => live,
    getActiveScopes: () => [{ scope: current, phase: "live" }],
  };
  function makeRoot(owner, parent) {
    return {
      isConnected: true,
      streaming: true,
      hasAttribute(name) {
        return name === "data-streaming" && this.streaming;
      },
      closest(selector) {
        if (selector === "[data-streaming]") return this.streaming ? this : parent;
        if (selector.includes("main.conversation")) return owner;
        if (selector === "[data-chat-node-key]") return row;
      },
      parentElement: parent,
    };
  }
  const root = makeRoot(pane),
    summary = makeRoot(pane, root),
    second = makeRoot(other);
  pane.querySelectorAll = () => [root, summary];
  other.querySelectorAll = () => [second];
  const events = [];
  const fade = {
    acceptsEdits: () => true,
    syncRoot: (el) => events.push(["start", el]),
    clearRoot: (el) => events.push(["end", el]),
    ingest: (el, records) => events.push(["add", el, ...records]),
  };
  const bridge = createFadeBridge({ MutationObserver: Observer }, stream, { blocked: () => false }, fade);
  bridge.sync();
  const watcher = active.get(root);
  assert.equal(active.size, 1);
  watcher.records.push("A");
  committed(stream, {});
  committed(stream, row);
  committed(stream, row);
  watcher.deliver(["B"]);
  assert.deepEqual(events, [
    ["start", root],
    ["add", root, "A"],
    ["add", root, "B"],
  ]);
  assert.deepEqual(bridge.snapshot(), {
    observers: 1,
    scans: 1,
    bulkBatches: 0,
    commitBatches: 1,
    observerBatches: 1,
  });
  current = other;
  bridge.sync();
  assert.equal(active.size, 1);
  assert.ok(active.has(second));
  watcher.deliver(["stale"]);
  active.get(second).records.push("last");
  live = false;
  bridge.sync();
  assert.deepEqual(events.slice(3), [
    ["end", root],
    ["start", second],
    ["add", second, "last"],
    ["end", second],
  ]);
  assert.equal(active.size, 0);
  bridge.dispose();
  committed(stream, row);
  bridge.sync();
  assert.equal(events.length, 7);
});

test("asynchronously mounted streaming roots are found and disconnected on attribute removal", () => {
  const { Observer, active } = observers();
  const stream = { isStreaming: () => true };
  const root = { nodeType: 1, isConnected: true, hasAttribute: () => true, closest: () => null };
  let syncs = 0,
    clears = 0;
  const bridge = createFadeBridge(
    { MutationObserver: Observer, document: {} },
    stream,
    { blocked: () => false },
    { acceptsEdits: () => true, syncRoot: () => syncs++, clearRoot: () => clears++ },
  );
  bridge.sync([{ type: "childList", target: {}, addedNodes: [root] }]);
  assert.equal(active.size, 1);
  root.hasAttribute = () => false;
  bridge.sync([{ attributeName: "data-streaming", target: root }]);
  assert.equal(active.size, 0);
  assert.equal(clears, 1);
  assert.equal(syncs, 1);
  bridge.dispose();
});

test("module notifications and late sheets merge into one cascade repair with CSSOM rebinding", async () => {
  const { Observer, active } = observers();
  const sheets = [];
  const head = {
    querySelectorAll: (query) => sheets.filter((item) => item.host === query.includes("data-plugin")),
    insertBefore(node, anchor) {
      sheets.splice(sheets.indexOf(node), 1);
      sheets.splice(anchor ? sheets.indexOf(anchor) : sheets.length, 0, node);
      node.sheet = {};
    },
  };
  function sheet(host) {
    return {
      host,
      parentNode: head,
      sheet: {},
      matches: () => host,
      compareDocumentPosition(node) {
        return sheets.indexOf(node) > sheets.indexOf(this) ? 4 : 0;
      },
      get nextSibling() {
        return sheets[sheets.indexOf(this) + 1];
      },
    };
  }
  const own = sheet(false),
    deferred = sheet(false),
    initial = sheet(true),
    late = sheet(true);
  sheets.push(initial, own, deferred);
  let publish,
    unsubscribed = 0,
    bound = 0,
    unbound = 0,
    repairs = 0,
    read;
  const host = {
    get: () => ({
      subscribeModules: (fn) => {
        publish = fn;
        return () => unsubscribed++;
      },
    }),
  };
  const dispose = bindThemeOrder(
    host,
    { MutationObserver: Observer, document: { head } },
    own,
    () => {
      bound++;
      return () => unbound++;
    },
    () => repairs++,
    (_, fn) => {
      read = fn;
    },
  );
  await Promise.resolve();
  assert.equal(repairs, 0);
  sheets.push(late);
  publish();
  publish();
  active.get(head).deliver([{ addedNodes: [late] }]);
  await Promise.resolve();
  assert.deepEqual(sheets, [initial, late, own, deferred]);
  assert.deepEqual(read(), { source: "modules", checks: 2, repairs: 1, errors: 0 });
  assert.equal(bound, 2);
  assert.equal(unbound, 1);
  publish();
  dispose();
  dispose();
  await Promise.resolve();
  assert.equal(unbound, 2);
  assert.equal(unsubscribed, 1);
  assert.equal(active.size, 0);
  assert.equal(read().checks, 2);
});

test("the native commit sets a mask only on eligible prose and never scans plain text updates", () => {
  const { Observer, active } = observers();
  const stream = { isStreaming: () => true },
    row = {};
  let excluded = false,
    marked = false,
    scans = 0;
  const last = {
    childElementCount: 2,
    matches: (selector) => selector.startsWith("p,ul"),
    querySelector: (selector) => {
      scans++;
      for (const child of [
        "button",
        "input",
        "select",
        "code",
        "a",
        "table",
        "math",
        "img",
        "svg",
        "[href]",
      ]) {
        assert.ok(selector.split(",").includes(child));
      }
      return excluded ? {} : null;
    },
  };
  const root = {
    nodeType: 1,
    isConnected: true,
    lastElementChild: last,
    hasAttribute: (key) => key === "data-streaming",
    closest: (selector) => (selector === "[data-chat-node-key]" ? row : null),
    toggleAttribute(key, enabled) {
      assert.equal(key, "data-cs-tail-mask");
      marked = enabled;
    },
    removeAttribute: () => (marked = false),
  };
  const bridge = createFadeBridge(
    { MutationObserver: Observer },
    stream,
    { blocked: () => false },
    { acceptsEdits: () => true, syncRoot() {}, clearRoot() {}, ingest() {} },
  );
  bridge.sync([{ attributeName: "data-streaming", target: root }]);
  assert.equal(marked, true);
  const watcher = active.get(root);
  for (let index = 0; index < 100; index++) {
    watcher.records.push({ type: "characterData" });
    committed(stream, row);
  }
  assert.equal(scans, 1);
  excluded = true;
  watcher.deliver([{ type: "childList" }]);
  assert.equal(marked, false);
  excluded = false;
  watcher.deliver([{ type: "attributes", attributeName: "role" }]);
  assert.equal(marked, true);
  bridge.dispose();
  assert.equal(marked, false);
});
