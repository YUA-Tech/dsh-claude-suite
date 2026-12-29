import { bindChatSignals } from "./chatSignals.js";
const SESSION = "data-conversation-session";
const KEY = "data-chat-node-key";
const USER = '[data-chat-flow-kind="user"]';

// Keys are only unique within a DSH session. Never pace another pane's
// row when a detached or replayed session shares the same chat key.
export function findChatRow(env, session, key, part) {
  if (!env.CSS?.escape || !key) return;
  const rows = env.document.querySelectorAll(
    "[" +
      KEY +
      '="' +
      env.CSS.escape(String(key)) +
      '"]' +
      (part === "response" || part === "reasoning" ? '[data-chat-group-part="' + part + '"]' : ""),
  );
  let match;
  for (const row of rows) {
    const owner = row.closest("[" + SESSION + "]");
    // A known session accepts only rows that prove they belong to it.
    if (session != null && owner?.getAttribute(SESSION) !== String(session)) continue;
    if (match) return;
    match = row;
  }
  return match;
}

export function createChatBinding(host, env, boundary, response, wake) {
  const panes = new Map();
  const markers = new WeakMap();
  const stats = {
    hits: 0,
    reused: 0,
    fallback: 0,
    signals: 0,
    runChanges: 0,
    nodeEvents: 0,
    nodeChanges: 0,
    errors: 0,
  };
  function release(pane) {
    markers.delete(pane);
    const item = panes.get(pane);
    panes.delete(pane);
    item?.signals?.dispose();
  }
  function clear() {
    for (const pane of panes.keys()) release(pane);
  }
  function attach(pane, owner, id) {
    const sessions = host.get?.("sessions") ?? host.sessions;
    const binding = sessions?.binding?.(id);
    let item = panes.get(pane);
    if (item && item.binding === binding && item.owner === owner && item.id === id) return item;
    if (item) release(pane);
    if (!binding || (binding.sessionId != null && binding.sessionId !== id)) return;
    const service = host.get?.("uiConversation") ?? host.uiConversation;
    const view = service?.binding?.(binding);
    const source = view?.target?.("chat");
    if (typeof source?.getSnapshot !== "function") return;
    item = { owner, id, binding, source };
    panes.set(pane, item);
    item.signals = bindChatSignals(
      item,
      view,
      () => {
        if (panes.get(pane) !== item) return;
        if (!pane.isConnected || !owner.isConnected || owner.getAttribute(SESSION) !== id)
          return release(pane);
        wake(pane);
      },
      stats,
    );
    return item;
  }
  function lookup(pane, owner) {
    const id = owner?.getAttribute(SESSION);
    if (!id || !env.CSS?.escape || owner.closest(boundary) !== pane) return release(pane);
    const item = attach(pane, owner, id);
    if (!item) return;
    const chat = item.source.getSnapshot();
    if (!Array.isArray(chat?.order) || typeof chat.nodes?.get !== "function") {
      item.signals.follow();
      item.last = item.user = null;
      return;
    }
    // Per-key lookup is bounded even for a tool-heavy turn. Never traverse
    // earlier pages, materialize nodes.values(), or retain message bodies.
    let answer, user, live;
    for (let i = chat.order.length - 1, left = 48; i >= 0 && left-- && !(answer && user); i--) {
      const key = chat.order[i];
      if (typeof key !== "string") return item.signals.follow();
      const node = chat.nodes.get(key);
      if (!node) return item.signals.follow();
      if (!answer && node.kind === "assistant-step") {
        answer = key;
        live = node.data?.status === "running";
      }
      if (node.kind === "user") {
        // A newer user turn can appear before any assistant row mounts.
        if (!answer) break;
        user = key;
      }
    }
    item.signals.follow(chat.nodes, live && user && item.signals.running() !== false ? answer : null);
    if (!answer || !user) {
      item.last = item.user = null;
      return;
    }
    function resolve(old, key, selector) {
      if (
        old?.isConnected &&
        old.getAttribute(KEY) === key &&
        old.matches(selector) &&
        owner.contains(old) &&
        old.closest(boundary) === pane
      ) {
        stats.reused++;
        return old;
      }
      const row = owner.querySelector(selector + "[" + KEY + '="' + env.CSS.escape(key) + '"]');
      return row?.closest(boundary) === pane ? row : null;
    }
    const last = resolve(item.last, answer, response);
    const input = resolve(item.user, user, USER);
    item.last = last;
    item.user = input;
    if (!last || !input) return;
    return { last, user: input };
  }
  return {
    marker(pane, selector) {
      const cached = markers.get(pane);
      if (cached?.isConnected && cached.matches(selector) && cached.closest(boundary) === pane)
        return cached;
      const node = pane.querySelector(selector);
      if (node) markers.set(pane, node);
      else markers.delete(pane);
      return node;
    },
    running(pane) {
      return panes.get(pane)?.signals?.running();
    },
    release,
    read(pane, owner) {
      try {
        const result = lookup(pane, owner);
        if (result) {
          stats.hits++;
          return result;
        }
      } catch {
        stats.errors++;
        release(pane);
      }
      stats.fallback++;
    },
    prune() {
      for (const [pane, item] of panes)
        if (
          !pane.isConnected ||
          !item.owner.isConnected ||
          item.owner.closest(boundary) !== pane ||
          item.owner.getAttribute(SESSION) !== item.id
        )
          release(pane);
    },
    clear,
    snapshot() {
      let watchedNodes = 0;
      for (const item of panes.values()) if (item.signals?.watching()) watchedNodes++;
      return { ...stats, panes: panes.size, watchedNodes };
    },
  };
}
