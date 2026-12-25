import { installStreamPacing } from "../engine/streamPacing.js";
export default function initNative() {
  const tokenKeys = [
      "totalTokens",
      "tokens",
      "tokenCount",
      "tokenTotal",
      "usageTotalTokens",
      "tokenUsage",
    ],
    messageKeys = ["messageCount", "messages", "msgCount"],
    tokenParts = [
      "uncachedInputTokens",
      "outputTokens",
      "cacheReadTokens",
      "cacheWriteTokens",
    ];
  function firstCount(I, V) {
    for (let index = 0; index < V.length; index++) {
      const p = I[V[index]];
      if (Number.isSafeInteger(p) && p >= 0) return p;
    }
    return 0;
  }
  // The host does not promise a model on a session summary, so this reads
  // whichever shape it happens to ship; an empty string means "not labelled"
  // and never invents one.
  function pickModel(summary) {
    for (const key of ["model", "modelId", "modelName", "modelLabel"]) {
      const value = summary?.[key];
      if (typeof value == "string" && value.trim())
        return value.trim().slice(0, 80);
      if (value && typeof value == "object") {
        const nested = value.id ?? value.name ?? value.model;
        if (typeof nested == "string" && nested.trim())
          return nested.trim().slice(0, 80);
      }
    }
    return "";
  }
  function projectUsageRow(summary, id) {
    return {
      id,
      updatedAt: Number.isFinite(summary.updatedAt) ? summary.updatedAt : 0,
      displayTitle: typeof summary.displayTitle == "string" ? summary.displayTitle : "",
      tokens: firstCount(summary, tokenKeys),
      messages: firstCount(summary, messageKeys),
      model: pickModel(summary),
    };
  }
  function equalUsageRow(previous, next) {
    return (
      !!previous &&
      previous.id === next.id &&
      previous.updatedAt === next.updatedAt &&
      previous.displayTitle === next.displayTitle &&
      previous.tokens === next.tokens &&
      previous.messages === next.messages &&
      previous.model === next.model
    );
  }
  function tokenTotal(usage) {
    if (!usage || typeof usage != "object") return null;
    let total = 0;
    for (let index = 0; index < tokenParts.length; index++) {
      const p = usage[tokenParts[index]];
      if (typeof p != "number" || !Number.isSafeInteger(p) || p < 0)
        return null;
      total += p;
    }
    return Number.isSafeInteger(total) ? total : null;
  }
  function createUsageStore() {
    const usageSubscribers = new Set(),
      rowSubscribers = new Set(),
      nativeInputActions = new Set();
    let rows = [],
      revision = 0,
      rowsById = new Map();
    function publishRows(nextRows) {
      if (nextRows.length === rows.length) {
        let _ = !0;
        for (let index = 0; index < nextRows.length; index++)
          if (!equalUsageRow(rows[index], nextRows[index])) {
            _ = !1;
            break;
          }
        if (_) return !1;
      }
      ((rows = nextRows), (rowsById = new Map()));
      for (let index = 0; index < nextRows.length; index++) rowsById.set(nextRows[index].id, nextRows[index]);
      revision++;
      for (const _ of [...rowSubscribers])
        try {
          _();
        } catch (error) {
          console.warn("[claude-suite] usage subscriber failed:", error);
        }
      return !0;
    }
    function emitNativeUsage(sessionId, tokens) {
      for (const s of [...usageSubscribers])
        try {
          s(sessionId, tokens);
        } catch {}
    }
    return {
      getRows: () => rows,
      getRevision: () => revision,
      getById: (G) => rowsById.get(G),
      publishRows,
      emitNativeUsage,
      onRows(G) {
        return (rowSubscribers.add(G), () => rowSubscribers.delete(G));
      },
      onNativeUsage(G) {
        return (usageSubscribers.add(G), () => usageSubscribers.delete(G));
      },
      nativeInputActions,
    };
  }
  function installNativeUsage(host, React, usageStore) {
    const slotName = "conversation.session.header.utilities";
    function UsageSlot(q) {
      return typeof q.useProjection != "function"
        ? null
        : React.createElement(UsageProjection, q);
    }
    function UsageProjection({ useProjection: q, sessionId: j }) {
      const G = tokenTotal(q("tokenUsage"));
      return (
        React.useEffect(() => {
          typeof j != "string" || G === null || usageStore.emitNativeUsage(j, G);
        }, [j, G]),
        null
      );
    }
    return host.slots.inject(slotName, () =>
      host.slots.register(
        {
          name: slotName,
          id: "claude-suite-native-usage",
          order: -20,
          inject: (q) => ({
            sessionId: q,
          }),
        },
        UsageSlot,
      ),
    );
  }
  function installNativeInput(host, React, usageStore) {
    const slotName = "conversation.hero.options";
    function N({ inputActions: X }) {
      return (
        React.useEffect(() => {
          if (!(
            !X ||
            typeof X.captureInsertion != "function" ||
            typeof X.insertText != "function"
          ))
            return (
              usageStore.nativeInputActions.add(X),
              () => {
                usageStore.nativeInputActions.delete(X);
              }
            );
        }, [X]),
        null
      );
    }
    return host.slots.inject(slotName, () =>
      host.slots.register(
        {
          name: slotName,
          id: "claude-suite-native-input",
          order: 100,
        },
        N,
      ),
    );
  }
  function installNativeStreamReveal(host, React, f, p, studio, env) {
    const N = "conversation.chat.node";
    if (f && typeof host?.slots?.entries === "function") {
      try { return installStreamPacing(host, React, f, p, studio, env) || (()=>{}) }
      catch { return ()=>{} }
    }
    if (
      !host?.slots ||
      typeof host.slots.inject != "function" ||
      typeof host.slots.register != "function" ||
      !f ||
      typeof f.notifyNativeReveal != "function"
    )
      return () => {};
    const X = p?.guard?.boundary
      ? p.guard.boundary("native-stream-reveal")
      : null;
    function q(j) {
      const G = !!(
          j &&
          (j.isStreaming ||
            j.streaming ||
            j.running ||
            j.status === "streaming" ||
            j.node?.streaming ||
            j.node?.running)
        ),
        _ = j?.element || j?.domNode || null;
      return (
        typeof React?.useEffect == "function" &&
          React.useEffect(() => {
            if (!G) return;
            const s = () => f.notifyNativeReveal(_);
            if (X) X.run(s);
            else
              try {
                s();
              } catch {}
          }, [G, _]),
        j?.children ?? null
      );
    }
    try {
      const j =
        typeof host.slots.getSlotMeta == "function"
          ? host.slots.getSlotMeta(N)
          : null;
      return j?.kind === "keyed"
        ? ()=>{}
        : host.slots.inject(N, () => {
            try {
              return host.slots.register(
                {
                  name: N,
                  id: "claude-suite-native-stream-reveal",
                  order: 90,
                },
                q,
              );
            } catch {
              return () => {};
            }
          });
    } catch {
      return () => {};
    }
  }
  return {
    projectUsageRow,
    equalUsageRow,
    tokenTotal,
    createUsageStore,
    installNativeUsage,
    installNativeInput,
    installNativeStreamReveal,
  };
}
