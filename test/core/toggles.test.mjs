// Module switches: what a user turns off has to stay off, survive a reload,
// and never be able to switch on something the build does not contain.

import test from "node:test";
import assert from "node:assert/strict";
import initToggles from "../../src/engine/toggles.js";

const { createToggleStore } = initToggles();

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
}

function envWith(storage) {
  const listeners = new Map();
  return {
    localStorage: storage,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type, event) {
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
  };
}

const DEFAULTS = { streamFade: true, alpha: true, serif: true };

test("every module starts on and a switched-off module survives a reload", () => {
  const storage = memoryStorage();
  const env = envWith(storage);
  const toggles = createToggleStore({ env, defaults: DEFAULTS });
  assert.deepEqual(toggles.get(), { streamFade: true, alpha: true, serif: true });
  assert.equal(toggles.is("alpha"), true);

  assert.equal(toggles.set("alpha", false), true);
  assert.equal(toggles.is("alpha"), false);
  assert.equal(toggles.set("alpha", false), false, "a no-op flip writes nothing");

  const reloaded = createToggleStore({ env, defaults: DEFAULTS });
  assert.equal(reloaded.is("alpha"), false);
  assert.equal(reloaded.is("serif"), true);
});

test("only known keys and real booleans are read back", () => {
  const storage = memoryStorage({
    "claude-suite-modules-v1": JSON.stringify({
      alpha: false,
      serif: "yes",
      streamFade: 0,
      injected: false,
    }),
  });
  const toggles = createToggleStore({ env: envWith(storage), defaults: DEFAULTS });
  assert.deepEqual(toggles.get(), { streamFade: true, alpha: false, serif: true });
  assert.deepEqual(toggles.names, ["streamFade", "alpha", "serif"]);
});

test("an unknown key is refused and never reaches storage", () => {
  const storage = memoryStorage();
  const toggles = createToggleStore({ env: envWith(storage), defaults: DEFAULTS });
  assert.equal(toggles.set("somethingElse", false), false);
  assert.equal(toggles.is("somethingElse"), true, "an unknown module reads as on");
  assert.equal(storage.map.size, 0);
});

test("subscribers see every flip and stop after unsubscribing", () => {
  const toggles = createToggleStore({
    env: envWith(memoryStorage()),
    defaults: DEFAULTS,
  });
  const seen = [];
  const off = toggles.subscribe((state) => seen.push(state.alpha));
  toggles.set("alpha", false);
  toggles.set("alpha", true);
  off();
  toggles.set("alpha", false);
  assert.deepEqual(seen, [false, true]);
});

test("a switch flipped in another window of the same host is followed", () => {
  const storage = memoryStorage();
  const env = envWith(storage);
  const toggles = createToggleStore({ env, defaults: DEFAULTS });
  const seen = [];
  toggles.subscribe((state) => seen.push(state.serif));
  storage.setItem(
    "claude-suite-modules-v1",
    JSON.stringify({ streamFade: true, alpha: true, serif: false }),
  );
  env.emit("storage", { key: "claude-suite-modules-v1" });
  env.emit("storage", { key: "something-else" });
  assert.deepEqual(seen, [false]);
  assert.equal(toggles.is("serif"), false);
});

test("reset restores the defaults and reports whether anything moved", () => {
  const toggles = createToggleStore({
    env: envWith(memoryStorage()),
    defaults: DEFAULTS,
  });
  assert.equal(toggles.reset(), false);
  toggles.set("streamFade", false);
  assert.equal(toggles.reset(), true);
  assert.deepEqual(toggles.get(), { streamFade: true, alpha: true, serif: true });
});

test("storage that throws leaves the switches usable for this session", () => {
  const env = {
    get localStorage() {
      throw new DOMException("Storage unavailable", "SecurityError");
    },
  };
  const toggles = createToggleStore({ env, defaults: DEFAULTS });
  assert.doesNotThrow(() => toggles.set("alpha", false));
  assert.equal(toggles.is("alpha"), false);
});

test("a malformed or hostile stored value cannot break the store", () => {
  for (const raw of ["", "null", "[]", "42", '{"alpha":', '{"__proto__":{"x":1}}']) {
    const toggles = createToggleStore({
      env: envWith(memoryStorage({ "claude-suite-modules-v1": raw })),
      defaults: DEFAULTS,
    });
    assert.deepEqual(toggles.get(), DEFAULTS, `stored ${JSON.stringify(raw)}`);
  }
});

test("desktop switches isolate modules and release cross-window listeners", () => {
  const storage = memoryStorage(), env = envWith(storage);
  const t = createToggleStore({env, defaults: DEFAULTS});
  const calls = [];
  t.watch("streamFade", value => calls.push(value));
  t.set("alpha", false);
  t.set("streamFade", false);
  env.emit("storage", {key:t.key});
  env.emit("storage", {key:t.key,newValue:null});
  t.dispose();
  env.emit("storage", {key:t.key});
  assert.equal(t.is("streamFade"),true);
  assert.deepEqual(calls,[false,true]);
});

test("ignore foreign storage clears and unchanged snapshots", () => {
  const storage = memoryStorage(), env = envWith(storage);
  const t = createToggleStore({env, defaults: DEFAULTS});
  t.set("alpha", false);
  const seen = [];
  t.subscribe(state => seen.push(state.alpha));
  env.emit("storage", {storageArea:memoryStorage(), key:null, newValue:null});
  assert.equal(t.is("alpha"), false);
  for (let i=0; i<20; i++) env.emit("storage", {storageArea:storage, key:t.key});
  env.emit("storage", {storageArea:storage, key:null, newValue:null});
  assert.deepEqual(seen, [true]);
  t.dispose();
});
