import test from "node:test";
import assert from "node:assert/strict";
import { installStreamPacing, scanFence, pacedRow } from "../../src/engine/streamPacing.js";
import { findChatRow } from "../../src/engine/chatBinding.js";

const owned = (id) => ({ getAttribute: () => id });
const makeRow = (session = "a") => ({
  isConnected: true,
  closest(s) {
    return s.includes("session") ? session && owned(session) : this;
  },
});

function mount() {
  const rows = [],
    refs = [],
    listeners = [],
    watched = [];
  let queries = 0,
    cursor,
    contexts = [];
  const env = {
    Intl,
    CSS: { escape: String },
    performance: { now: () => 0 },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    document: Object.assign(new EventTarget(), {
      querySelectorAll() {
        queries++;
        return rows;
      },
    }),
  };
  const React = {
    useRef: () => (refs[cursor] ??= { current: null }),
    useState: () => [0, () => {}],
    useLayoutEffect: (fn) => {
      fn();
    },
    createContext: () => ({ value: null, Provider: Symbol("provider") }),
    useContext: () => contexts.at(-1) ?? null,
    createElement: (type, props, child) => ({ type, props, child }),
  };
  // Minimal renderer: one hook slot per tree depth.
  function render(element, depth = 0) {
    if (typeof element?.type === "symbol") {
      contexts.push(element.props.value);
      const out = render(element.child, depth);
      contexts.pop();
      return out;
    }
    if (typeof element?.type !== "function") return element;
    cursor = depth;
    return render(element.type(element.props), depth + 1);
  }
  const inner = (props) => props.node;
  const slot = {
    module: "@deepseek-ai/dsh-client-ui-chat",
    options: { key: "assistant-step" },
    component: inner,
  };
  const host = { slots: { entries: () => [slot] }, on: (_, fn) => (listeners.push(fn), () => {}) };
  const stream = {
    watchReasoning: (row) => {
      const w = { row, off: false };
      watched.push(w);
      return () => (w.off = true);
    },
  };
  const dispose = installStreamPacing(host, React, stream, null, null, env);
  return {
    rows,
    slot,
    inner,
    dispose,
    watched,
    queries: () => queries,
    changed: () => listeners.forEach((fn) => fn("conversation.chat.node")),
    show: (text, kind = "text") =>
      render({
        type: slot.component,
        props: {
          sessionId: "a",
          groupPart: kind === "reasoning" ? "reasoning" : undefined,
          node: { key: "k", data: { status: "running", blocks: [{ kind, text }] } },
        },
      }),
  };
}

test("a row mounted after the first commit is associated on the next chunk", () => {
  const p = mount();
  p.show("A", "reasoning");
  const row = makeRow();
  p.rows.push(row);
  p.show("AB", "reasoning");
  p.show("ABC", "reasoning");
  assert.equal(p.queries(), 2, "retries until found, then stops querying");
  assert.ok(pacedRow(row));
  assert.equal(p.watched.length, 1);
  p.dispose();
  assert.equal(p.watched[0].off, true);
});

test("a replaced row releases the old watcher and binds the new one", () => {
  const p = mount(),
    first = makeRow(),
    second = makeRow();
  p.rows.push(first);
  p.show("A", "reasoning");
  first.isConnected = false;
  p.rows.splice(0, 1, second);
  p.show("AB", "reasoning");
  assert.equal(p.watched[0].off, true);
  assert.equal(p.watched[1].row, second);
  assert.equal(pacedRow(first), undefined);
  p.dispose();
});

test("rows without a session owner are neither chosen nor make a match ambiguous", () => {
  const rows = [makeRow(null)];
  const find = () =>
    findChatRow({ CSS: { escape: String }, document: { querySelectorAll: () => rows } }, "a", "k");
  assert.equal(find(), undefined);
  rows.push(makeRow("a"));
  assert.equal(find(), rows[1]);
});

test("an in-place component swap is taken over again and restored on dispose", () => {
  const p = mount(),
    replacement = (props) => props.node;
  const first = p.slot.component;
  p.slot.component = replacement;
  p.changed();
  assert.notEqual(p.slot.component, replacement);
  p.slot.component = first;
  p.changed();
  assert.equal(p.slot.component, first, "an earlier wrapper is adopted, not re-wrapped");
  p.dispose();
  assert.equal(p.slot.component, p.inner);
});

test("a third-party wrapper is preserved and text is paced only once", () => {
  const p = mount(),
    ours = p.slot.component;
  const theirs = (props) => ({ type: ours, props });
  p.slot.component = theirs;
  p.changed();
  p.show("A");
  const shown = p.show("ABC");
  assert.equal(shown.data.blocks[0].text, "A");
  assert.equal(p.queries(), 2, "only the outer pacer looks up the row");
  p.dispose();
  assert.equal(p.slot.component, theirs);
});

test("lone CR and Unicode separators do not hide a fence", () => {
  const fence = (text) => scanFence({ offset: 0, open: "" }, text);
  assert.equal(fence("intro\r~~~js\rlet a"), true);
  assert.equal(fence("~~~\rx\r~~~\rafter"), false);
  assert.equal(fence("~~~js\u2028meta\nbody"), true);
});

test("production Module identity wins over minified Cordis diagnostics, with fail-open handover", () => {
  const fixture = mount();
  fixture.slot.registrant = "Nv";
  fixture.slot.module = "@deepseek-ai/dsh-client-ui-chat";
  fixture.slot.component = fixture.inner;
  fixture.changed();
  assert.notEqual(fixture.slot.component, fixture.inner);
  assert.equal(fixture.show("A").data.blocks[0].text, "A");
  assert.equal(fixture.show("AB").data.blocks[0].text, "A");
  fixture.slot.module = "@other/plugin";
  fixture.slot.registrant = "@deepseek-ai/dsh-client-ui-chat";
  fixture.changed();
  assert.equal(fixture.slot.component, fixture.inner);
  fixture.dispose();
});

test("older Chat without module metadata requires both declared seats and same-owner siblings", async () => {
  const { ownsAssistant } = await import("../../src/engine/chatSlot.js");
  const chat = (key) => ({ options: { key }, locale: "chat", registrant: "Xv" });
  const candidate = chat("assistant-step"),
    user = chat("user"),
    tail = chat("turn-tail");
  const single = { scope: "session", kind: "single" };
  candidate.children = {
    "conversation.chat.reasoning.body": single,
    "conversation.chat.message.images": single,
  };
  candidate.inject = () => ({});
  const entries = [candidate, user, tail];
  assert.equal(ownsAssistant(candidate, entries), true);
  assert.equal(ownsAssistant(candidate, [candidate, user]), false);
  user.registrant = "other";
  assert.equal(ownsAssistant(candidate, entries), false);
  user.registrant = "Xv";
  candidate.module = "other";
  assert.equal(ownsAssistant(candidate, entries), false);
  delete candidate.module;
  delete candidate.children["conversation.chat.message.images"];
  assert.equal(ownsAssistant(candidate, entries), false);
});
