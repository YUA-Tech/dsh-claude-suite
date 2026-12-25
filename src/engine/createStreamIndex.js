// Each controller owns one index. Changes invalidate only ranges that touch edited nodes.
export function createStreamIndex({
  NODE_TEXT, SHOW_ELEMENT, SHOW_TEXT, POSITION_PRECEDING, isAfterTail,
  NODE_FILTER, textLength, doc, stats, dropFromBucket,
}) {
  function freshState(now) {
    return {
      index: new WeakMap(),
      last: null,
      walker: null,
      total: 0,
      speedEma: 0,
      waveAt: 0,
      lastTime: now,
      items: [],
      settling: false,
    };
  }

  function makeEntry(node, len) {
    return { node, len, emittedEnd: 0, tailItem: null };
  }

  // Walk the whole root. Excluded subtrees are rejected, so a code block, link,
  // or syntax-highlighted run costs one selector test instead of one per text node.
  function fullScan(root, state, previous) {
    stats.fullScans++;
    state.index = new WeakMap();
    state.last = null;
    const walker = doc.createTreeWalker(root, SHOW_ELEMENT | SHOW_TEXT, NODE_FILTER);
    const entries = [];
    let total = 0;
    let node;
    while ((node = walker.nextNode())) {
      stats.nodesVisited++;
      if (node.nodeType !== NODE_TEXT) continue;
      const len = textLength(node);
      if (!len) continue;
      const entry = makeEntry(node, len);
      // A node that survived the rebuild keeps what was already revealed of it,
      // so a cluster completed by a later tick is not faded a second time.
      const before = previous?.get(node);
      if (before) {
        entry.emittedEnd = before.emittedEnd;
        entry.tailItem = before.tailItem;
      }
      state.index.set(node, entry);
      state.last = node;
      total += len;
      entries.push(entry);
    }
    state.total = total;
    state.walker = walker;
    return { total, entries };
  }

  // Resume the existing walker after the last known text node: only nodes that
  // appeared since the previous pass are visited. If an already-indexed node
  // appears after `state.last`, DOM order changed and a rebuild is required.
  function forwardScan(root, state) {
    if (!state.walker || !state.last || !state.last.isConnected || !root.contains(state.last)) {
      return null;
    }
    stats.forwardScans++;
    const walker = state.walker;
    try {
      walker.currentNode = state.last;
    } catch {
      return null;
    }
    const discovered = [];
    let node;
    while ((node = walker.nextNode())) {
      stats.nodesVisited++;
      if (node.nodeType !== NODE_TEXT) continue;
      const len = textLength(node);
      if (!len) continue;
      if (state.index.has(node)) return null;
      const entry = makeEntry(node, len);
      state.index.set(node, entry);
      state.last = node;
      state.total += len;
      discovered.push(entry);
    }
    return discovered;
  }

  function isTailSide(node, tail) {
    if (!tail || !tail.isConnected) return false;
    if (node === tail) return true;
    if (typeof node.compareDocumentPosition !== "function") return true;
    const rel = node.compareDocumentPosition(tail);
    if (typeof rel !== "number") return true;
    return Boolean(rel & POSITION_PRECEDING);
  }

  // What happened to a node's text. A record that carries the previous value can
  // prove it; without one the length is the only evidence and is taken at face
  // value, which is why an unrecorded shrink is treated as a rewrite.
  function classifyChange(node, oldValue, previous, len) {
    if (typeof oldValue !== "string" || oldValue.length !== previous) {
      if (len > previous) return "append";
      if (len < previous) return "rewrite";
      return "same";
    }
    const now = node.nodeValue || "";
    if (len > previous && now.startsWith(oldValue)) return "append";
    if (len < previous && oldValue.startsWith(now)) return "truncate";
    if (len === previous && now === oldValue) return "same";
    return "rewrite";
  }

  // A node whose text changed under the offsets this controller is holding: the
  // revealed prefix can only be as long as the text that is still there, and a
  // range that is still fading would be painting characters it was never created
  // for. Both are retired instead of being left to drift.
  function invalidateNode(state, node, len) {
    const entry = state.index.get(node);
    if (entry) {
      entry.emittedEnd = Math.min(entry.emittedEnd, len);
      entry.tailItem = null;
    }
    let retired = 0;
    for (let head = 0; head < state.items.length; head++) {
      const item = state.items[head];
      if (item.node === node && !item.stale) {
        item.stale = true;
        retired++;
      }
    }
    stats.invalidations += retired;
  }

  // Fold a changed node into the index.
  function reconcile(root, state, node, oldValue, tail, added) {
    const entry = state.index.get(node);
    if (!entry) return;
    if (!node.isConnected || !root.contains(node)) {
      invalidateNode(state, node, 0);
      return;
    }
    const len = textLength(node);
    const previous = entry.len;
    const kind = classifyChange(node, oldValue, previous, len);
    if (kind === "same") return;
    entry.len = len;
    state.total += len - previous;
    stats.nodesVisited++;
    if (kind === "append") {
      if (!isTailSide(node, tail)) return;
      added.push({ node, entry, from: previous, to: len });
      return;
    }
    if (kind === "truncate") {
      // The text that is still there is the text that was there: only the tail is
      // gone. The revealed prefix is clamped, and the ranges that pointed past the
      // new end retire themselves on the next paint.
      entry.emittedEnd = Math.min(entry.emittedEnd, len);
      if (entry.tailItem && entry.tailItem.end > len) entry.tailItem = null;
      return;
    }
    invalidateNode(state, node, len);
  }

  // Structural rebuild after non-tail insertion, deletion, move, or tail loss.
  // Surviving nodes keep their revealed prefix; removed or newly-excluded items
  // are retired immediately; only genuinely post-tail new text can fade.
  function rebuildStructure(root, state, charBatch, singleNode, singleOldValue, added) {
    stats.rebuilds++;
    const prevIndex = state.index;
    const prevTail = state.last;
    const prevTailEntry = prevTail ? prevIndex.get(prevTail) : null;
    const { entries } = fullScan(root, state, prevIndex);

    for (let head = 0; head < state.items.length; head++) {
      const item = state.items[head];
      if (!item.stale && !state.index.has(item.node)) {
        item.stale = true;
        dropFromBucket(item);
        stats.invalidations++;
      }
    }

    const tailSurvived = Boolean(prevTail && state.index.has(prevTail));
    const tailStillTail =
      tailSurvived &&
      state.last &&
      (state.last === prevTail || (!prevIndex.has(state.last) && isAfterTail(state.last, prevTail)));

    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      if (prevIndex.has(entry.node)) {
        if (entry.emittedEnd > entry.len) entry.emittedEnd = entry.len;
        if (entry.tailItem && entry.tailItem.end > entry.len) entry.tailItem = null;
        continue;
      }
      if (tailSurvived && isAfterTail(entry.node, prevTail)) {
        added.push({ node: entry.node, entry, from: 0, to: entry.len });
      } else {
        entry.emittedEnd = entry.len;
      }
    }

    const reconcileSurvived = (node, oldValue) => {
      const prevEntry = prevIndex.get(node);
      const curEntry = state.index.get(node);
      if (!prevEntry || !curEntry || (curEntry.len === prevEntry.len && typeof oldValue !== "string")) return;
      const kind = classifyChange(node, oldValue, prevEntry.len, curEntry.len);
      if (kind === "append") {
        if (node === prevTail && tailStillTail) {
          added.push({ node, entry: curEntry, from: prevEntry.len, to: curEntry.len });
        }
      } else if (kind === "truncate") {
        curEntry.emittedEnd = Math.min(curEntry.emittedEnd, curEntry.len);
        if (curEntry.tailItem && curEntry.tailItem.end > curEntry.len) curEntry.tailItem = null;
      } else if (kind === "rewrite") {
        invalidateNode(state, node, curEntry.len);
      }
    };

    let tailHandled = false;
    if (singleNode) {
      if (singleNode === prevTail) tailHandled = true;
      reconcileSurvived(singleNode, singleOldValue);
    } else if (charBatch) {
      for (let index = 0; index < charBatch.length; index++) {
        const rec = charBatch[index];
        if (rec.node === prevTail) tailHandled = true;
        reconcileSurvived(rec.node, rec.oldValue);
      }
    }
    if (!tailHandled && prevTail && prevTailEntry) {
      reconcileSurvived(prevTail, undefined);
    }
  }

  return { freshState, fullScan, forwardScan, reconcile, rebuildStructure };
}
