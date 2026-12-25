// Host events contain cumulative totals. Keep the largest pending value per
// session, then let the ledger decide whether the persisted total changed.
export function createTokenWriter(ledger, stream, onChange, clock = globalThis) {
  const pending = new Map();
  let timer = null;
  let dirty = false;
  let retries = 0;
  let disposed = false;

  function schedule(delay, force) {
    timer = clock.setTimeout(() => flush(force), delay);
  }

  function queue(id, tokens) {
    if (disposed || typeof id !== "string" || !id || !Number.isSafeInteger(tokens) || tokens <= 0) return;
    retries = 0;
    pending.set(id, Math.max(tokens, pending.get(id) || 0));
    if (timer === null) schedule(stream?.isStreaming?.() ? 4000 : 1500, false);
  }

  function flush(force = false) {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
    let changed = false;
    for (const [id, tokens] of pending) {
      if (ledger.record(id, tokens)) changed = true;
    }
    pending.clear();
    if (changed) dirty = true;
    if (dirty) {
      if (!force && stream?.isStreaming?.()) {
        if (!disposed) schedule(10000, true);
      } else if (ledger.save()) {
        dirty = false;
        retries = 0;
      } else if (!disposed && retries < 3) {
        schedule(2000 * 2 ** retries++, true);
      }
    }
    if (changed && !disposed) onChange();
  }

  return {
    queue,
    flush,
    forget(id) {
      pending.delete(id);
    },
    clear() {
      if (timer !== null) clock.clearTimeout(timer);
      timer = null;
      pending.clear();
      dirty = false;
      retries = 0;
    },
    onStream({ streaming }) {
      if (!disposed && !streaming && (pending.size || dirty)) flush(true);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      flush(true);
    },
  };
}
