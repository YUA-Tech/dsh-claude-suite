export const MUTATION_CHILD = 1;
export const MUTATION_ATTR = 2;
export const MUTATION_CHAR = 4;
export const MUTATION_ALL = MUTATION_CHILD | MUTATION_ATTR | MUTATION_CHAR;

const types = Object.freeze({
  __proto__: null,
  childList: MUTATION_CHILD,
  attributes: MUTATION_ATTR,
  characterData: MUTATION_CHAR,
});

export function mutationMask(value) {
  if (Number.isInteger(value) && value > 0)
    return value & MUTATION_ALL || MUTATION_ALL;
  return types[value] || MUTATION_ALL;
}

export function listenerMask(listener) {
  return mutationMask(listener.mask || listener.type);
}

// Snapshot membership once. A callback may unsubscribe, stop or restart the engine.
export function createDispatcher(metrics, enabled, generation, report) {
  return function dispatch(
    records,
    subscriptions,
    accept,
    snapshot,
    combinedMask,
  ) {
    const epoch = generation();
    if (epoch === null || !records.length || !subscriptions.size) return;
    const current = () => generation() === epoch;
    const listeners = snapshot || [...subscriptions];
    const measured = enabled();
    if (measured) {
      metrics.domBatches++;
      metrics.domRecords += records.length;
    }
    let mask = combinedMask || 0;
    if (!mask) for (const listener of listeners) mask |= listenerMask(listener);
    const reportError = (error) => {
      if (measured && current()) metrics.domErrors++;
      report(error);
    };
    // Keep one ordered list for mixed subscriptions and lazy buckets for single types.
    const accepted = [];
    let acceptedMask = 0;
    for (const record of records) {
      if (!current()) return;
      const type = types[record.type];
      if (!(type & mask)) continue;
      try {
        if (!accept(record)) continue;
        accepted.push(record);
        acceptedMask |= type;
      } catch (error) {
        reportError(error);
      }
    }
    if (!accepted.length) return;
    // A single-kind batch can satisfy multiple subscriptions directly.
    // Only materialize a subset if a listener actually needs it.
    let buckets;
    for (const listener of listeners) {
      if (!current()) return;
      if (!subscriptions.has(listener)) continue;
      const wanted = listenerMask(listener) & acceptedMask;
      if (!wanted) continue;
      let candidates = accepted;
      if (wanted !== acceptedMask) {
        buckets ??= [];
        candidates = buckets[wanted] ??= accepted.filter(
          record => wanted & types[record.type],
        );
      }
      let matches;
      try {
        for (const record of candidates) {
          if (!current()) return;
          if (!subscriptions.has(listener)) break;

          if (measured) metrics.domFilterCalls++;
          if (listener.filter(record)) (matches ??= []).push(record);
        }
        if (matches && current() && subscriptions.has(listener)) {
          if (measured) metrics.domDeliveries++;
          listener.callback(matches);
        }
      } catch (error) {
        reportError(error);
      }
    }
  };
}
