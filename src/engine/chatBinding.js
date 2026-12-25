// Read DSH's retained view only. Subscribing to target("chat") would activate
// that view for the session lifetime. openTurn is the narrower lifecycle signal.
const SESSION = "data-conversation-session";
const KEY = "data-chat-node-key";
const USER = '[data-chat-flow-kind="user"]';

// Keys are only unique within a DSH session. Never pace another pane's
// row when a detached or replayed session shares the same chat key.
export function findChatRow(env,session,key,part) {
  if (!env.CSS?.escape || !key) return;
  const rows = env.document.querySelectorAll('['+KEY+'="'+env.CSS.escape(String(key))+'"]'+
    (part==="response" || part==="reasoning" ? '[data-chat-group-part="'+part+'"]' : ""));
  let match;
  for (const row of rows) {
    const owner=row.closest("["+SESSION+"]");
    // A known session accepts only rows that prove they belong to it.
    if (session != null && owner?.getAttribute(SESSION)!==String(session)) continue;
    if (match) return;
    match=row;
  }
  return match;
}

export function createChatBinding(host, env, boundary, response, wake) {
  const panes = new Map();
  const markers = new WeakMap();
  const stats = {hits:0, reused:0, fallback:0, signals:0, errors:0};
  function release(pane) {
    markers.delete(pane);
    const item = panes.get(pane);
    panes.delete(pane);
    try { item?.off?.() } catch { stats.errors++ }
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
    item = {owner,id,binding,source};
    panes.set(pane,item);
    const signal = view.openTurn;
    if (typeof signal?.subscribe === "function" && typeof signal.getSnapshot === "function") {
      let turn = signal.getSnapshot();
      item.off = signal.subscribe(() => {
        if (panes.get(pane) !== item) return;
        try {
          const next = signal.getSnapshot();
          if (next === turn) return;
          turn = next;
          if (!pane.isConnected || owner.getAttribute(SESSION) !== id) return release(pane);
          stats.signals++;
          wake(pane);
        } catch { stats.errors++; release(pane) }
      });
    }
    return item;
  }
  function lookup(pane, owner) {
    const id = owner?.getAttribute(SESSION);
    if (!id || !env.CSS?.escape || owner.closest(boundary) !== pane) return release(pane);
    const item = attach(pane,owner,id);
    if (!item) return;
    const chat = item.source.getSnapshot();
    if (!Array.isArray(chat?.order) || typeof chat.nodes?.get !== "function") {
      item.last = item.user = null;
      return;
    }
    // Per-key lookup is bounded even for a tool-heavy turn. Never traverse
    // earlier pages, materialize nodes.values(), or retain message bodies.
    let answer, user;
    for (let i=chat.order.length-1, left=48; i>=0 && left-- && !(answer && user); i--) {
      const key = chat.order[i];
      if (typeof key !== "string") return;
      const node = chat.nodes.get(key);
      if (!node) return;
      if (!answer && node.kind === "assistant-step") answer=key;
      if (node.kind === "user") {
        // A newer user turn can appear before any assistant row mounts.
        if (!answer) break;
        user=key;
      }
    }
    if (!answer || !user) {
      item.last = item.user = null;
      return;
    }
    function resolve(old,key,selector) {
      if (old?.isConnected && old.getAttribute(KEY) === key && old.matches(selector) &&
          owner.contains(old) && old.closest(boundary) === pane) {
        stats.reused++;
        return old;
      }
      const row = owner.querySelector(selector+'['+KEY+'="'+env.CSS.escape(key)+'"]');
      return row?.closest(boundary) === pane ? row : null;
    }
    const last = resolve(item.last,answer,response);
    const input = resolve(item.user,user,USER);
    item.last = last;
    item.user = input;
    if (!last || !input) return;
    return {last,user:input};
  }
  return {
    marker(pane, selector) {
      const cached = markers.get(pane);
      if (cached?.isConnected && cached.matches(selector) && cached.closest(boundary) === pane) return cached;
      const node = pane.querySelector(selector);
      if (node) markers.set(pane,node);
      else markers.delete(pane);
      return node;
    },
    read(pane,owner) {
      try {
        const result = lookup(pane,owner);
        if (result) { stats.hits++; return result }
      } catch { stats.errors++; release(pane) }
      stats.fallback++;
    },
    prune() {
      for (const [pane,item] of panes)
        if (!pane.isConnected || !item.owner.isConnected || item.owner.closest(boundary)!==pane ||
            item.owner.getAttribute(SESSION)!==item.id) release(pane);
    },
    clear,
    snapshot:()=>({...stats,panes:panes.size}),
  };
}
