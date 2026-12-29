import assert from "node:assert/strict";
import test from "node:test";
import { createChatBinding, findChatRow } from "../../src/engine/chatBinding.js";

function fixture() {
  const pane = { isConnected: true };
  const owner = {
    isConnected: true,
    closest: () => pane,
    contains: (r) => r.owner === owner,
    getAttribute: () => session.sessionId,
    querySelector: (q) => (q.includes("assistant") ? answer : user),
  };
  const row = (key) => ({
    owner,
    isConnected: true,
    getAttribute: () => key,
    closest: () => pane,
    matches: () => true,
  });
  let session = { sessionId: "id" },
    answer = row("a"),
    user = row("u"),
    reads = 0,
    off = 0,
    wakes = 0,
    activations = 0;
  const listeners = [];
  const chat = {
    order: ["u", "a"],
    nodes: {
      get(k) {
        reads++;
        return { kind: k === "a" ? "assistant-step" : k === "u" ? "user" : "tool" };
      },
    },
  };
  const source = {
    getSnapshot: () => chat,
    subscribe() {
      activations++;
    },
  };
  const view = {
    target: (key) => (key === "chat" ? source : null),
    openTurn: {
      getSnapshot: () => 1,
      subscribe(fn) {
        listeners.push(fn);
        return () => off++;
      },
    },
  };
  const host = { sessions: { binding: () => session }, uiConversation: { binding: () => view } };
  const bridge = createChatBinding(host, { CSS: { escape: String } }, "pane", "assistant", () => wakes++);
  return {
    pane,
    owner,
    bridge,
    chat,
    answer,
    listeners,
    source,
    session,
    read: () => bridge.read(pane, owner),
    replace: () => (session = { sessionId: "id" }),
    counts: () => ({ reads, off, wakes, activations }),
  };
}

test("binding generation is distinct from session ID and cached DOM cannot cross panes", () => {
  const f = fixture();
  assert.equal(f.read().last, f.answer);
  f.replace();
  f.read();
  assert.equal(f.counts().off, 1);
  f.listeners[0]();
  f.answer.closest = () => ({});
  assert.equal(f.read(), undefined);
  f.owner.isConnected = false;
  f.bridge.prune();
  f.bridge.clear();
  assert.deepEqual(f.counts(), { reads: 6, off: 2, wakes: 0, activations: 0 });
});

test("long tool trails and unavailable host stores fall back without activation", () => {
  const f = fixture();
  f.chat.order.push(...Array(10000).fill("tool"));
  assert.equal(f.read(), undefined);
  assert.equal(f.counts().reads, 48);
  f.source.getSnapshot = () => {
    throw Error("unmounted");
  };
  assert.equal(f.read(), undefined);
  assert.equal(f.bridge.snapshot().panes, 0);
  assert.equal(f.bridge.snapshot().fallback, 2);
  assert.equal(f.counts().activations, 0);
});

test("identical node keys are scoped to their owner session and ambiguous matches are skipped", () => {
  const row = (id) => ({ closest: () => ({ getAttribute: () => id }) });
  const rows = [row("a"), row("b")];
  const find = () =>
    findChatRow(
      { CSS: { escape: String }, document: { querySelectorAll: () => rows } },
      "b",
      "1",
      "response",
    );
  assert.equal(find(), rows[1]);
  rows.push(row("b"));
  assert.equal(find(), undefined);
  rows.splice(1);
  assert.equal(find(), undefined);
});

test("a new prompt without a reply cannot reuse the previous turn", () => {
  const f = fixture();
  assert.equal(f.read().last, f.answer);
  f.chat.order.push("u");
  assert.equal(f.read(), undefined);
});

function keyed(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    getSnapshot: () => value,
    subscribe(callback) {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    push(snapshot) {
      value = snapshot;
      for (const callback of [...listeners]) callback();
    },
    listeners,
  };
}

test("one live key filters text appends and releases the source at turn end", () => {
  const f = fixture(),
    run = keyed({ running: true });
  const step = (kind, text, status = "running") => ({
    kind: "assistant-step",
    data: { blocks: [{ text, kind }], status },
  });
  const answer = keyed(step("reasoning", ""));
  f.session.session = run;
  f.chat.nodes.get = (key) => (key === "a" ? answer.getSnapshot() : { kind: "user" });
  f.chat.nodes.source = (key) => {
    assert.equal(key, "a");
    return answer;
  };
  f.read();
  f.read();
  assert.equal(f.bridge.running(f.pane), true);
  assert.equal(answer.listeners.size, 1);
  const [late] = answer.listeners;
  for (let index = 0; index < 1000; index++) answer.push(step("reasoning", String(index)));
  assert.equal(f.counts().wakes, 0);
  answer.push(step("text", "reply"));
  assert.equal(f.counts().wakes, 1);
  answer.push(step("text", "reply", "complete"));
  run.push({ running: false });
  assert.equal(f.bridge.running(f.pane), false);
  assert.equal(f.counts().wakes, 3);
  f.read();
  assert.equal(f.bridge.snapshot().watchedNodes, 0);
  assert.equal(answer.listeners.size, 0);
  late();
  f.bridge.clear();
  f.bridge.clear();
  assert.equal(run.listeners.size, 0);
  assert.equal(f.counts().wakes, 3);
  assert.equal(f.counts().activations, 0);
});

test("key and run subscriptions cannot survive a binding change or wake a stale generation", () => {
  const f = fixture(),
    run = keyed({ running: true });
  const node = { kind: "assistant-step", data: { status: "running", blocks: [] } };
  const current = keyed(node);
  f.session.session = run;
  f.chat.nodes.get = (key) => (key === "a" ? node : { kind: "user" });
  f.chat.nodes.source = () => current;
  f.read();
  const [stale] = run.listeners;
  const next = f.replace();
  next.session = keyed({ running: false });
  f.read();
  assert.equal(current.listeners.size + run.listeners.size, 0);
  assert.equal(f.bridge.running(f.pane), false);
  stale();
  assert.equal(f.counts().wakes, 0);
  f.owner.isConnected = false;
  next.session.push({ running: true });
  assert.equal(next.session.listeners.size, 0);
  assert.equal(f.bridge.snapshot().panes, 0);
});

test("a failing key source leaves run changes and DOM lookup available", () => {
  const f = fixture();
  const run = (f.session.session = keyed({ running: true }));
  f.chat.nodes.get = (key) =>
    key === "a" ? { kind: "assistant-step", data: { status: "running" } } : { kind: "user" };
  f.chat.nodes.source = () => {
    throw Error("host remounted");
  };
  assert.equal(f.read().last, f.answer);
  assert.equal(f.bridge.snapshot().errors, 1);
  run.push({ running: false });
  assert.equal(f.counts().wakes, 1);
  f.bridge.clear();
});
