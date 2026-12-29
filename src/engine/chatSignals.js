// Use the retained session and one keyed Chat source. Subscribing to the
// entire target would activate it for the rest of the session's lifetime.
export function bindChatSignals(item, view, wake, stats) {
  let closed = false,
    nodeWatch,
    stopRun,
    stopTurn;
  function cancel(watch) {
    if (!watch) return;
    watch.active = false;
    const unsubscribe = watch.off;
    watch.off = null;
    try {
      unsubscribe?.();
    } catch {
      stats.errors++;
    }
  }
  function observe(source, select, changed) {
    if (typeof source?.subscribe !== "function" || typeof source.getSnapshot !== "function") return;
    const watch = { active: true };
    try {
      let value = select(source.getSnapshot());
      watch.value = value;
      const update = () => {
        if (closed || !watch.active) return;
        try {
          const next = select(source.getSnapshot());
          if (next === value) return;
          watch.value = value = next;
          changed();
        } catch {
          stats.errors++;
          cancel(watch);
          wake();
        }
      };
      watch.off = source.subscribe(update);
      if (!watch.active || closed) cancel(watch);
      return watch;
    } catch {
      stats.errors++;
      cancel(watch);
    }
  }
  const run = (snapshot) => (typeof snapshot?.running === "boolean" ? snapshot.running : undefined);
  stopRun = observe(item.binding.session, run, () => {
    stats.runChanges++;
    wake();
  });
  stopTurn = observe(
    view.openTurn,
    (turn) => turn,
    () => {
      stats.signals++;
      wake();
    },
  );

  // A text append already has its own React commit. Only changes in the
  // assistant's presentation can require a new pane snapshot.
  function presentation(node) {
    stats.nodeEvents++;
    const data = node?.data,
      blocks = data?.blocks;
    if (node?.kind !== "assistant-step" || data?.status !== "running") return null;
    return blocks?.[blocks.length - 1]?.kind ?? "";
  }
  function follow(store, key) {
    if (nodeWatch?.active && nodeWatch.store === store && nodeWatch.key === key) return;
    cancel(nodeWatch);
    nodeWatch = null;
    if (closed || !key || typeof store?.source !== "function") return;
    try {
      const watch = observe(store.source(key), presentation, () => {
        stats.nodeChanges++;
        wake();
      });
      if (watch) {
        watch.store = store;
        watch.key = key;
        nodeWatch = watch;
      }
    } catch {
      stats.errors++;
    }
  }
  return {
    follow,
    running: () => (stopRun?.active ? stopRun.value : undefined),
    watching: () => !!nodeWatch?.active,
    dispose() {
      if (closed) return;
      closed = true;
      cancel(nodeWatch);
      cancel(stopTurn);
      cancel(stopRun);
    },
  };
}
