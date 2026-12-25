// Per-module switches.
//
// The suite installs a handful of independent modules into a host it does not
// own, and a user who wants none of them should pay for none of them. A switch
// is therefore not a CSS class: turning a module off disposes whatever it
// installed — listeners, observers, timers, style nodes, DOM marks — and turning
// it back on installs it again from scratch.
//
// The store itself is deliberately dumb: a whitelisted map of booleans, persisted
// under one key, with change notifications. Which module a key belongs to, and
// what "off" has to undo, is the entry's business.

export default function initToggles() {
  function createToggleStore({
    env = null,
    key = "claude-suite-modules-v1",
    defaults = {},
  } = {}) {
    const known = Object.keys(defaults);
    const state = {};
    for (const name of known) state[name] = defaults[name] !== false;
    const subscribers = new Set();

    function load() {
      try {
        const raw = env?.localStorage?.getItem?.(key);
        const parsed = raw ? JSON.parse(raw) : null;
        if (!parsed || typeof parsed != "object" || Array.isArray(parsed))
          return;
        // Only known keys, only booleans: a stale or hand-edited file can never
        // switch on something the build does not have.
        for (const name of known)
          if (typeof parsed[name] == "boolean") state[name] = parsed[name];
      } catch {}
    }

    function save() {
      try {
        env?.localStorage?.setItem?.(key, JSON.stringify(state));
      } catch {}
    }

    function emit() {
      if (!subscribers.size) return;
      const snapshot = get();
      for (const fn of [...subscribers]) {
        try {
          fn(snapshot);
        } catch {}
      }
    }

    function get() {
      return { ...state };
    }

    function is(name) {
      return state[name] !== false;
    }

    function set(name, on) {
      if (!known.includes(name)) return false;
      const next = !!on;
      if (state[name] === next) return false;
      state[name] = next;
      save();
      emit();
      return true;
    }

    function reset() {
      let changed = false;
      for (const name of known) {
        const next = defaults[name] !== false;
        if (state[name] !== next) {
          state[name] = next;
          changed = true;
        }
      }
      if (!changed) return false;
      save();
      emit();
      return true;
    }

    function subscribe(fn) {
      if (typeof fn != "function") return () => {};
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    }

    function watch(name, fn) {
      let previous = is(name);
      return subscribe(() => {
        const next = is(name);
        if (previous === next) return;
        previous = next;
        fn(next);
      });
    }

    function onStorage(event) {
      if (event?.key != null && event.key !== key) return;
      try {
        if (event?.storageArea && event.storageArea !== env?.localStorage) return;
      } catch { return; }
      const before = get();
      if (event?.newValue === null) {
        for (const name of known) state[name] = defaults[name] !== false;
      } else load();
      if (known.some(name => before[name] !== state[name])) emit();
    }
    function dispose() {
      subscribers.clear();
      try { env?.removeEventListener?.("storage", onStorage); } catch {}
    }
    try { env?.addEventListener?.("storage", onStorage); } catch {}
    load();
    return { get, is, set, reset, subscribe, watch, dispose, key, names: known.slice() };
  }
  return { createToggleStore };
}
