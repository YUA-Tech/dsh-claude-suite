import { pacedRow } from "./streamPacing.js";
export * from "./revealTiming.js";
import { FADE_BUCKETS, FADE_TAIL_MIN, FADE_CATCHUP_MS, FADE_SETTLE_MS, FADE_ITEM_CAP, FADE_BUCKET_PCTS, FADE_HIGHLIGHT_CSS, bucketFor, revealPlan, revealDuration, revealBeat } from "./revealTiming.js";
import { scanGraphemes } from "./streamGraphemes.js";
import { createStreamIndex } from "./createStreamIndex.js";
// CSS Custom Highlight reveal with no wrappers or text mutations.
//
// Selectively adapted from Laplace-bit/dsh-smooth-stream (MIT, see NOTICE.md) for
// the highlight-bucket approach, and from the timeline model of
// yangjh0127/dsh-lumina (MIT, see NOTICE.md) for the continuous reveal cursor and
// the catch-up compression. Neither plugin's buffered output, glyph overlay or
// colour/glow layers are used: the host's own text stays the only text.
//
// Three properties matter here and are the reason for most of the code below:
//
//   1. The text is never hidden or delayed. Every new character is in the DOM at
//      full layout the moment the host appends it; the highlight only changes how
//      opaque it is painted, starting from a readable floor.
//   2. The index stores node lengths, never absolute offsets. A streaming reply
//      grows at the tail and is re-rendered above it, so an offset table is the
//      one thing that cannot stay correct; a length per node cannot go stale in a
//      way that points a range at the wrong characters.
//   3. The reveal is one continuous wave across batches. Each unit is born when
//      the wave reaches it, not when its batch arrived, so neighbouring units
//      differ by one spacing step instead of jumping at every batch boundary.

const NODE_ELEMENT = 1;
const NODE_TEXT = 3;
const SHOW_ELEMENT = 1;
const SHOW_TEXT = 4;
const FILTER_ACCEPT = 1;
const FILTER_REJECT = 2;
// DOCUMENT_POSITION_* bits.
const POSITION_PRECEDING = 2;
const POSITION_FOLLOWING = 4;
const POSITION_CONTAINS = 8;
const POSITION_CONTAINED_BY = 16;

export { graphemesIn, fallbackClusters, segmentGraphemeRanges } from "./streamGraphemes.js";
// Index by elapsed progress. FADE_BUCKET_PCTS supplies the opacity at that position.
// When units are being merged, a unit may not cut a word in half: the wave then
// reads as phrases instead of as arbitrary slices. Scripts that do not write words
// in spaces keep the plain count-based merge.
const WORD_CHAR = /[\p{L}\p{N}\p{M}\u{2019}'\-]/u;
const UNSPACED_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

function continuesWord(text, offset) {
  if (offset <= 0 || offset >= text.length) return false;
  const before = text[offset - 1];
  const after = text[offset];
  if (!WORD_CHAR.test(before) || !WORD_CHAR.test(after)) return false;
  return !UNSPACED_SCRIPT.test(before) && !UNSPACED_SCRIPT.test(after);
}

// Cursive/joining scripts (Arabic, Syriac, N'Ko, Devanagari) lose glyph shaping
// across CSS Custom Highlight range seams, so adjacent clusters in the same word
// stay grouped in one reveal unit (bounded so long runs still animate progressively).
function isJoinedScriptChar(code) {
  if (code < 0x0600) return false;
  return (
    code <= 0x077f ||
    (code >= 0x07c0 && code <= 0x07ff) ||
    (code >= 0x08a0 && code <= 0x097f)
  );
}

const excludedTags = "A PRE CODE KBD SAMP VAR MARK DEL INS MATH MJX-CONTAINER SVG SCRIPT STYLE TEXTAREA INPUT BUTTON SELECT";
const EXCLUDED_TAGS = new Set((excludedTags + " " + excludedTags.toLowerCase()).split(" "));
const FADE_EXCLUDED_ATTR_SELECTOR =
  '[href],[role="link"],.katex,.katex-display,.shiki,.hljs,[class*="hljs-"],.token,[data-highlighted],[role="button"],[contenteditable],[hidden],[aria-hidden="true"]';

function isExcludedElement(node) {
  if (!node || node.nodeType !== NODE_ELEMENT) return false;
  if (EXCLUDED_TAGS.has(node.tagName)) return true;
  const style = node.style;
  if (style && (style.color || style.backgroundColor)) return true;
  if (typeof node.hasAttributes === "function" && !node.hasAttributes()) return false;
  return Boolean(node.matches?.(FADE_EXCLUDED_ATTR_SELECTOR));
}

function isExcludedNode(node, root) {
  let cur = node?.nodeType === NODE_ELEMENT ? node : node?.parentElement;
  while (cur && cur !== root) {
    if (isExcludedElement(cur)) return true;
    cur = cur.parentElement;
  }
  return false;
}

function isAfterTail(node, tail) {
  if (!node || !tail || !tail.isConnected || node === tail) return false;
  if (typeof tail.compareDocumentPosition !== "function") return false;
  const rel = tail.compareDocumentPosition(node);
  if (typeof rel !== "number") return false;
  return (
    (rel & POSITION_FOLLOWING) !== 0 &&
    (rel & (POSITION_PRECEDING | POSITION_CONTAINS | POSITION_CONTAINED_BY)) === 0
  );
}

function isUnindexedNonTail(root, state, tail, node) {
  return (
    node &&
    node.isConnected &&
    root.contains(node) &&
    !state.index.has(node) &&
    !isAfterTail(node, tail) &&
    !isExcludedNode(node, root)
  );
}

const NODE_FILTER = Object.freeze({
  acceptNode(node) {
    if (node.nodeType === NODE_ELEMENT)
      return isExcludedElement(node) ? FILTER_REJECT : FILTER_ACCEPT;
    return FILTER_ACCEPT;
  },
});

function textLength(node) {
  return node?.length ?? node?.nodeValue?.length ?? 0;
}

// `hint` accepts what the observer has: one node, a list of nodes or
// `{node, oldValue}` records, or a structured `{chars, added, hasRemoved}` batch.
// Both callers handle the single-text fast path before reaching here.
function normalizeBatch(list) {
  const seen = new Map();
  for (const entry of list) {
    const node = entry?.node ?? entry;
    if (!node || node.nodeType !== NODE_TEXT) continue;
    // The first record of a node carries the oldest value, which is the one a
    // prefix check has to be made against.
    if (!seen.has(node)) seen.set(node, entry?.node ? entry.oldValue : undefined);
  }
  return [...seen].map(([node, oldValue]) => ({ node, oldValue }));
}

const sharedBuckets = new WeakMap();

function shareBuckets(registry, HighlightCtor) {
  let entry = sharedBuckets.get(registry);
  if (!entry) {
    entry = {
      buckets: Array.from({ length: FADE_BUCKETS }, () => new HighlightCtor()),
      users: 0,
      registered: false,
    };
    sharedBuckets.set(registry, entry);
  }
  return entry;
}

const sharedStyles = new WeakMap();

function sharedStyle(doc) {
  let entry = sharedStyles.get(doc);
  if (!entry) {
    entry = {
      el: null,
      users: 0,
      mount(text) {
        if (!entry.el?.isConnected) {
          const style = doc.createElement("style");
          style.setAttribute?.("data-cs-fade-style", "1");
          style.setAttribute?.("data-claude-transient-style", "fade");
          style.textContent = text;
          doc.head.appendChild?.(style);
          entry.el = style;
        }
        entry.users += 1;
      },
      unmount() {
        if (entry.users === 0) return;
        entry.users -= 1;
        if (entry.users > 0) return;
        entry.el?.remove?.();
        entry.el = null;
      },
    };
    sharedStyles.set(doc, entry);
  }
  return entry;
}

export function createStreamFadeController({ env, cse, studio, media } = {}) {
  const doc = env?.document;
  const clock = () => env.performance?.now?.() ?? Date.now();
  const cssApi = env?.CSS;
  const HighlightCtor = env?.Highlight;
  const supported = Boolean(
    doc &&
      cssApi?.highlights &&
      typeof HighlightCtor === "function" &&
      typeof doc.createRange === "function" &&
      typeof doc.createTreeWalker === "function",
  );

  // A live Range tracks every intermediate Text.data assignment, even between
  // paints. Our reconciliation already owns the offsets, including rewrites.
  let StaticRangeCtor = env?.StaticRange;
  let checkedStatic = false;
  function createRange(node, start, end) {
    if (StaticRangeCtor) {
      try {
        const range = new StaticRangeCtor({ startContainer: node, startOffset: start,
          endContainer: node, endOffset: end });
        if (checkedStatic || new HighlightCtor().add(range).has(range)) {
          checkedStatic = true;
          return range;
        }
      } catch {}
      StaticRangeCtor = null;
    }
    const range = doc.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    return range;
  }

  let disabled = false;
  let pressureLevel = 0;
  // A disposed controller must stay inert. The frame task can already be in the
  // scheduler's hand when dispose() runs, and an observer record that was queued
  // before the driver disconnected can still be delivered: without this flag a
  // late paint re-registers the buckets and re-mounts the style element, so the
  // document keeps a highlight registration and a stylesheet for a controller
  // nobody owns any more.
  let disposed = false;
  let taskId = 0, timer = null, flushingEdits = false;
  let bucketsRegistered = false;
  let styleMounted = false;
  let dirtyPaint = false;
  let lastPaintAt = -Infinity;
  // The highlight registry is one per document, and so are the names in it: two
  // panes streaming at once share the buckets instead of the second one
  // replacing the first one's registry entries and leaving its text unpainted.
  const shared = supported ? shareBuckets(cssApi.highlights, HighlightCtor) : null;
  const buckets = shared ? shared.buckets : [];
  const roots = new Map();
  // Preserve the earliest oldValue per text node until this frame paints.
  // Merge DOM changes and text edits into a single reconciliation per paint.
  const edits = new Map();
  // Most frames edit a single Text. Allocate a lookup table only for a second node.
  function editList(first) {
    return first.others ? [first, ...first.others.values()] : [first];
  }

  function ingest(root, records) {
    if (!canRun()) return clearRoot(root, { graceful: false });
    const pending = edits.get(root);
    let chars = pending?.chars;
    let added = pending?.added, hasRemoved = pending?.hasRemoved || false;
    // Syntax highlighters replace whole token trees. The index never enters
    // pre/code, so internal removals cannot invalidate a prose range. A move
    // across the boundary still produces a record on the prose parent.
    for (const change of records) {
      const parent = change.type === "characterData" ? change.target.parentElement : change.target;
      if (parent?.closest?.("pre,code")) continue;
      if (change.type === "characterData") {
        const node = change.target;
        if (node.nodeType !== NODE_TEXT) continue;
        if (!chars) {
          chars = { node, oldValue: change.oldValue, others: null };
        } else if (chars.node === node || chars.others?.has(node)) {
          stats.mergedEdits++;
        } else {
          chars.others ??= new Map();
          chars.others.set(node, { node, oldValue: change.oldValue });
        }
      } else if (change.type === "childList") {
        hasRemoved ||= !!change.removedNodes?.length;
        // A removal already requires one rebuild from the final DOM.
        if (hasRemoved) added = null;
        else for (const node of change.addedNodes ?? []) (added ??= []).push(node);
      }
    }
    if (chars || added || hasRemoved) {
      edits.set(root,{chars,added,hasRemoved});
      dirtyPaint = true;
      schedulePaint();
    }
  }
  function applyEdits(root, now, pending) {
    const {chars,added,hasRemoved} = pending;
    if (added || hasRemoved)
      syncRoot(root, now, {chars:chars ? editList(chars) : [], added:added ?? [], hasRemoved});
    else syncRoot(root, now, chars.others ? editList(chars) : chars, true);
  }
  function flushEdits(now) {
    for (const [root, pending] of edits) {
      edits.delete(root);
      if (root.isConnected) applyEdits(root, now, pending);
    }
  }
  // Counting the work the reveal itself adds, not just the scan: ranges created,
  // highlight writes per frame, and how often the schedule had to be compressed.
  // A number that only says "the scan is incremental" cannot show a reveal that
  // got more expensive.
  const stats = {
    mergedEdits: 0,
    fullScans: 0,
    forwardScans: 0,
    nodesVisited: 0,
    rebuilds: 0,
    graphemes: 0,
    units: 0,
    ranges: 0,
    bucketWrites: 0,
    bucketAdds: 0,
    bucketDrops: 0,
    bucketNames: 0,
    bucketNamesMax: 0,
    paints: 0,
    compressions: 0,
    extended: 0,
    dropped: 0,
    invalidations: 0,
  };

  function mountFadeStyle() {
    if (styleMounted || !doc?.head || typeof doc.createElement !== "function") return;
    // DSH's theme presenter reads computed style on every <style> insertion.
    // The installed theme already contains the rules. Keep the standalone
    // stylesheet path for a disabled theme or an independent controller.
    if (doc.head.querySelector?.("style[data-cs-theme]")) return;
    sharedStyle(doc).mount(FADE_HIGHLIGHT_CSS);
    styleMounted = true;
  }

  function unmountFadeStyle() {
    if (!styleMounted) return;
    styleMounted = false;
    sharedStyle(doc).unmount();
  }

  function registerBuckets() {
    if (!shared || bucketsRegistered) return;
    bucketsRegistered = true;
    shared.users += 1;
    if (shared.registered) return;
    shared.registered = true;
    for (let index = 0; index < FADE_BUCKETS; index++) {
      cssApi.highlights.set(`cs-fade-${index}`, buckets[index]);
    }
  }

  function unregisterBuckets() {
    if (!shared || !bucketsRegistered) return;
    bucketsRegistered = false;
    shared.users = Math.max(0, shared.users - 1);
    if (shared.users > 0) return;
    shared.registered = false;
    for (let index = 0; index < FADE_BUCKETS; index++) {
      cssApi.highlights.delete(`cs-fade-${index}`);
    }
  }

  function canRun() {
    if (disposed || !supported || disabled || env.__CS_FADE_OFF__ === true) return false;
    if (doc.visibilityState === "hidden") return false;
    if (studio?.blocked?.("stream")) return false;
    if (
      media?.matches?.("(prefers-reduced-motion: reduce)") ||
      media?.matches?.("(forced-colors: active)")
    ) {
      return false;
    }
    const policy = doc.documentElement?.getAttribute("data-claude-cse-motion-policy") || "";
    return policy !== "off" && policy !== "quiet";
  }

  function cancelWait() {
    if (timer != null) env.clearTimeout(timer);
    timer = null;
  }
  function stopFrame() {
    cancelWait();
    if (taskId && cse?.cancel) cse.cancel(taskId);
    taskId = 0;
  }

  // The set operation is one write; the name it belongs to is what the browser
  // actually re-resolves, so the two are counted apart. A frame that moves a
  // hundred ranges between a dozen names costs a dozen highlight invalidations,
  // not a hundred, and only the second number is bounded by FADE_BUCKETS.
  const touched = new Uint8Array(FADE_BUCKETS);
  let touchedCount = 0;

  function touchBucket(index) {
    if (touched[index]) return;
    touched[index] = 1;
    touchedCount++;
  }

  function dropFromBucket(item) {
    if (item.bucket < 0) return;
    try {
      buckets[item.bucket].delete(item.range);
    } catch {}
    stats.bucketWrites++;
    stats.bucketDrops++;
    touchBucket(item.bucket);
    item.bucket = -1;
  }

  // Entries outlive the animation in long, still-streaming replies.
  function retire(state, item) {
    dropFromBucket(item);
    const entry = state.index.get(item.node);
    if (entry?.tailItem === item) entry.tailItem = null;
  }

  // The host removes data-streaming before the final fade finishes.
  // Only keep the selector alive for that short interval.
  const endMarker = "data-cs-fade-end";
  function releaseRoot(root, state) {
    if (state.ownsEnd && root.getAttribute?.(endMarker) === "1")
      root.removeAttribute?.(endMarker);
    edits.delete(root);
    for (let head = 0; head < state.items.length; head++) dropFromBucket(state.items[head]);
    state.items = [];
    roots.delete(root);
  }

  // Every root of this controller has already dropped its own ranges by the time
  // this runs, so the shared buckets are left holding only other panes' items.
  function releaseEverything() {
    stopFrame();
    unmountFadeStyle();
    unregisterBuckets();
  }

  function clearRoot(root, { graceful = true } = {}) {
    if (!root) return;
    const pending = edits.get(root);
    edits.delete(root);
    if (pending && graceful && root.isConnected && canRun())
      applyEdits(root, undefined, pending);
    const state = roots.get(root);
    if (!state) return;
    // A reply that stopped streaming while its last characters are still fading
    // should let them land, not snap to full opacity. Only a root that left the
    // document, or an explicit stop, drops the ranges immediately.
    if (graceful && root.isConnected && canRun()) {
      dirtyPaint = true;
      if (state.items.length && !root.hasAttribute?.("data-streaming") && !root.hasAttribute?.(endMarker)) {
        root.setAttribute?.(endMarker, "1");
        state.ownsEnd = true;
      }
      settleState(state, clock());
      schedulePaint();
      return;
    }
    releaseRoot(root, state);
    if (roots.size === 0 && !edits.size) releaseEverything();
  }

  function clearAll() {
    edits.clear();
    for (const [root, state] of roots) releaseRoot(root, state);
    releaseEverything();
  }

  // Bring the remaining fade to a close quickly: items already in flight keep
  // their progress, and anything still waiting starts now.
  function settleState(state, now) {
    for (let head = 0; head < state.items.length; head++) {
      const item = state.items[head];
      if (item.born > now) item.born = now;
      if (item.duration > FADE_SETTLE_MS) {
        // Shorten the remaining ramp without changing the current opacity.
        item.born = now - (now - item.born) * FADE_SETTLE_MS / item.duration;
        item.duration = FADE_SETTLE_MS;
      }
    }
    state.waveAt = now;
    state.settling = true;
  }

  function paintNow(now = clock()) {
    // Reuse the paint callback. Never queue another RAF from syncRoot here.
    taskId = 0;
    if (edits.size && canRun()) {
      flushingEdits = true;
      try { flushEdits(now); } finally { flushingEdits = false; }
    }
    if (!dirtyPaint && lastPaintAt >= 0 && now > lastPaintAt && now - lastPaintAt < (pressureLevel ? 10 : 6) && cse?.schedule) {
      taskId = cse.schedule(runPaint, "mixed");
      return true;
    }
    dirtyPaint = false;
    lastPaintAt = now;
    stats.paints++;
    touched.fill(0);
    touchedCount = 0;
    if (!canRun()) {
      clearAll();
      return false;
    }

    let activeCount = 0;

    for (const [root, state] of roots) {
      if (!root.isConnected || root.closest?.('[hidden],[aria-hidden="true"],[data-claude-ghost]')) {
        releaseRoot(root, state);
        continue;
      }
      const items = state.items;
      // Compact in place so retired live Ranges stop tracking DOM edits immediately.
      let write = 0;
      let previousNode = null;
      let usableLength = -1;
      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        if (item.stale || now - item.born >= item.duration) {
          retire(state, item);
          continue;
        }
        // Adjacent graphemes share a Text node. Only reuse reads within this paint.
        if (previousNode !== item.node) {
          previousNode = item.node;
          usableLength = previousNode.isConnected ? textLength(previousNode) : -1;
        }
        if (!validateRange(item, usableLength)) {
          retire(state, item);
          continue;
        }
        const bucketIdx = bucketFor((now - item.born) / item.duration);
        // Only the bucket that actually changed is touched; the previous frame's
        // highlight sets stay valid, so no range is re-added each frame.
        if (bucketIdx !== item.bucket) {
          dropFromBucket(item);
          buckets[bucketIdx].add(item.range);
          stats.bucketWrites++;
          stats.bucketAdds++;
          touchBucket(bucketIdx);
          item.bucket = bucketIdx;
        }
        if (write !== index) items[write] = item;
        write++;
      }
      activeCount += write;
      if (items.length !== write) items.length = write;
      if (items.length === 0 && (state.settling || !root.hasAttribute?.("data-streaming"))) {
        releaseRoot(root, state);
      }
    }

    stats.bucketNames += touchedCount;
    if (touchedCount > stats.bucketNamesMax) stats.bucketNamesMax = touchedCount;

    if (activeCount > 0 && cse?.schedule) {
      // Only sleep for a fading tail. Fresh edits always win the next paint.
      if (env.setTimeout && env.clearTimeout)
        timer = env.setTimeout(schedulePaint, pressureLevel ? 24 : 12);
      else taskId = cse.schedule(runPaint, "mixed");
    } else if (activeCount === 0 && !roots.size) {
      // Keep the sheet and empty buckets stable between chunks of one response.
      // No RAF runs while the stream is idle.
      unmountFadeStyle();
      unregisterBuckets();
    }
    return activeCount > 0;
  }

  function itemAlive(item, now) {
    if (item.stale) return false;
    if (now - item.born >= item.duration) return false;
    return item.node.isConnected && validateRange(item, textLength(item.node));
  }

  function validateRange(item, length) {
    const { node, range, start, end } = item;
    if (end > length) return false;
    if (checkedStatic && StaticRangeCtor) return true;
    if (range.startContainer !== node) return false;
    // Setting Text.data collapses live ranges, even on prefix-preserving
    // appends. Rewrites have already been invalidated by reconciliation.
    if (range.startOffset !== start || range.endOffset !== end) {
      try {
        range.setStart(node,start);
        range.setEnd(node,end);
      } catch { return false; }
    }
    return true;
  }

  function runPaint() { return paintNow(); }

  function schedulePaint() {
    if (taskId || flushingEdits) return;
    cancelWait();
    if (!canRun()) return;
    if (cse?.schedule) taskId = cse.schedule(runPaint, "mixed");
    else paintNow();
  }

  const { freshState, fullScan, forwardScan, reconcile, rebuildStructure } = createStreamIndex({
    NODE_TEXT, SHOW_ELEMENT, SHOW_TEXT, POSITION_PRECEDING, isAfterTail,
    NODE_FILTER, textLength, doc, stats, dropFromBucket,
  });
  // A pane that is torn down while another pane keeps streaming leaves its state
  // behind until the next paint, and an idle controller schedules no paint at all.
  // The same sweep the frame already performs is therefore done on every sync, so
  // a detached root cannot hold its text nodes, its index and its ranges for the
  // lifetime of the controller.
  function sweepDetachedRoots() {
    for (const [root, state] of roots) {
      if (root.isConnected) continue;
      releaseRoot(root, state);
    }
    if (roots.size === 0 && !bucketsRegistered) return;
    if (roots.size === 0 && !edits.size) releaseEverything();
  }

  function syncRoot(root, now = clock(), hint = null, textOnly = false) {
    if (!root || !canRun()) {
      clearRoot(root, { graceful: false });
      return 0;
    }
    if (!flushingEdits) sweepDetachedRoots();
    let state = roots.get(root);
    const added = [];
    if (!state) {
      state = freshState(now);
      roots.set(root, state);
      const { total: initial, entries } = fullScan(root, state, null);
      state.lastTime = now;
      if (initial === 0) return 0;
      // A short opening chunk fades in full; whatever was already on screen is
      // history and stays exactly as it is.
      if (initial <= FADE_TAIL_MIN) {
        for (const entry of entries) added.push({ node: entry.node, entry, from: 0, to: entry.len });
      }
    } else {
      state.settling = false;
      // The tail is captured before the walk: discovering new nodes moves it, and
      // a batch that also touched the previous tail has to be judged against the
      // tail as it was when the batch was delivered.
      const tail = state.last;
      let singleNode = null;
      let singleOldValue;
      let charBatch = null;
      let singleAdded = null;
      let addedHints = null;
      let hasRemoved = false;

      if (hint) {
        if (textOnly && hint.node?.nodeType === NODE_TEXT) {
          singleNode = hint.node;
          singleOldValue = hint.oldValue;
        } else if (typeof hint.nodeType === "number") {
          if (hint.nodeType === NODE_TEXT) singleNode = hint;
          else if (hint.nodeType === NODE_ELEMENT) singleAdded = hint;
        } else if (Array.isArray(hint)) {
          if (hint.length === 1) {
            const first = hint[0];
            const n = first?.node ?? first;
            if (n?.nodeType === NODE_TEXT) {
              singleNode = n;
              singleOldValue = first?.node ? first.oldValue : undefined;
            }
          } else if (hint.length > 1) {
            charBatch = textOnly ? hint : normalizeBatch(hint);
          }
        } else if (typeof hint === "object") {
          hasRemoved = Boolean(hint.hasRemoved);
          if (hint.added?.length === 1) singleAdded = hint.added[0];
          else if (hint.added?.length > 1) addedHints = hint.added;
          if (hint.chars?.length === 1) {
            const first = hint.chars[0];
            const n = first?.node ?? first;
            if (n?.nodeType === NODE_TEXT) {
              singleNode = n;
              singleOldValue = first?.node ? first.oldValue : undefined;
            }
          } else if (hint.chars?.length > 1) {
            charBatch = normalizeBatch(hint.chars);
          }
        }
      }

      let needsRebuild = false;
      if (tail) {
        if (hasRemoved || !tail.isConnected || !root.contains(tail)) {
          needsRebuild = true;
        } else if (singleAdded) {
          if (
            singleAdded.isConnected &&
            root.contains(singleAdded) &&
            (state.index.has(singleAdded) || !isAfterTail(singleAdded, tail))
          ) {
            needsRebuild = true;
          }
        } else if (addedHints) {
          // A contiguous sibling run needs only one document-order probe.
          // Moves, detached nodes and discontinuities break the chain.
          let previous = null;
          for (let index = 0; index < addedHints.length; index++) {
            const n = addedHints[index];
            if (!n?.isConnected || !root.contains(n)) {
              previous = null;
              continue;
            }
            const adjacent = previous && n.previousSibling === previous;
            previous = n;
            if (state.index.has(n) || (!adjacent && !isAfterTail(n, tail))) {
              needsRebuild = true;
              break;
            }
          }
        }
        if (!needsRebuild) {
          if (singleNode) {
            if (isUnindexedNonTail(root, state, tail, singleNode)) needsRebuild = true;
          } else if (charBatch) {
            for (let index = 0; index < charBatch.length; index++) {
              if (isUnindexedNonTail(root, state, tail, charBatch[index].node)) {
                needsRebuild = true;
                break;
              }
            }
          }
        }
      }

      // Only the dedicated observer supplies a complete character-only
      // batch. Keep walking for partial hints, new nodes and tree changes.
      const indexed = textOnly && tail && (singleNode ? state.index.has(singleNode) :
        charBatch?.every(edit => state.index.has(edit.node)));
      const discovered = needsRebuild ? null : indexed ? [] : forwardScan(root, state);
      if (discovered === null) {
        if (!state.last) {
          // The root held no indexable text when it was last looked at — a reply
          // that had not rendered yet, or one whose only text was inside a code
          // block. Everything that appears in it now arrived while the scanner
          // was watching, so it is new text, however much of it there is.
          const { entries } = fullScan(root, state, null);
          for (const entry of entries) added.push({ node: entry.node, entry, from: 0, to: entry.len });
        } else {
          rebuildStructure(root, state, charBatch, singleNode, singleOldValue, added);
        }
      } else {
        if (singleNode) {
          reconcile(root, state, singleNode, singleOldValue, tail, added);
          if (singleNode !== tail) reconcile(root, state, tail, undefined, tail, added);
        } else if (charBatch) {
          let tailHandled = false;
          for (const { node, oldValue } of charBatch) {
            if (node === tail) tailHandled = true;
            reconcile(root, state, node, oldValue, tail, added);
          }
          // An unhinted append is the ordinary case for a coalesced batch, and the
          // tail's own length is the cheapest truth available for it.
          if (!tailHandled) reconcile(root, state, tail, undefined, tail, added);
        } else {
          reconcile(root, state, tail, undefined, tail, added);
        }
        // TreeWalker already returns a pure append in document order.
        // Only sort when reconciled edits may precede or interleave it.
        const mixedOrder = added.length > 0;
        for (const entry of discovered) added.push({ node: entry.node, entry, from: 0, to: entry.len });
        if (mixedOrder && added.length > 1) sortByDocumentOrder(added);
      }
    }

    let chars = 0;
    for (let index = 0; index < added.length; index++) chars += added[index].to - added[index].from;
    if (!chars) return state.items.length;
    // Ignore DOM-only churn and forget the last burst after a tool pause.
    const dt = Math.max(8, now - state.lastTime);
    state.speedEma = dt > 800 ? 0 : state.speedEma * .65 + chars * 350 / dt;
    state.lastTime = now;
    const speed = studio?.speed?.();
    const speedMult = Number.isFinite(speed) && speed > 0 ? speed : 1;
    const plan = revealPlan({ chars, rateCps: state.speedEma });
    // Budget before constructing DOM Ranges. Keep existing highlights alive.
    const itemLimit = pressureLevel >= 2 ? 48 : pressureLevel >= 1 ? 96 : FADE_ITEM_CAP;
    if (pressureLevel > 0) plan.unitSize = Math.max(pressureLevel >= 2 ? 3 : 2, plan.unitSize, Math.ceil(chars / (itemLimit / 4)));
    const duration = Math.max(1, Math.min(revealDuration(state.speedEma),
      pressureLevel >= 2 ? 120 : pressureLevel >= 1 ? 180 : Infinity) / speedMult);
    // The host adapter already spaces batches. Avoid queuing a second wave.
    const paced = pacedRow(root);
    const spacing = (paced ? Math.min(4,plan.spacing) : plan.spacing) / speedMult;

    // Units never span two text nodes, and a unit that would complete a cluster
    // which was already revealed extends the item that revealed it instead of
    // starting a second fade over the same characters.
    const units = [];
    let count = 0;
    let current = null;
    for (const seg of added) {
      const text = seg.node.nodeValue || "";
      const entry = seg.entry ?? state.index.get(seg.node);
      if (current && current.node !== seg.node) current = null;
      scanGraphemes(text, seg.from, seg.to, (gs, ge) => {
        stats.graphemes++;
        if (entry && gs < entry.emittedEnd) {
          const item = entry.tailItem;
          // The cluster the append completed overlaps the range that revealed its
          // first half, so that range grows to hold the whole cluster instead of a
          // second fade starting over the same characters.
          const overlaps = item && item.node === seg.node && gs >= item.start && gs <= item.end;
          if (overlaps && itemAlive(item, now)) {
            if (ge > item.end || gs < item.start) {
              const start = Math.min(item.start, gs);
              const end = Math.max(item.end, ge);
              try {
                if (typeof item.range.setEnd === "function") {
                  item.range.setEnd(seg.node, end);
                  item.range.setStart(seg.node, start);
                } else {
                  const replacement = createRange(seg.node, start, end);
                  dropFromBucket(item);
                  item.range = replacement;
                }
                item.start = start;
                item.end = end;
              } catch { item.stale = true; }
            }
            entry.emittedEnd = Math.max(entry.emittedEnd, item.end);
            stats.extended++;
          }
          // Otherwise the characters were revealed a while ago and have settled:
          // leaving them alone is correct, re-fading them is not.
          return;
        }
        const joined =
          current &&
          current.node === seg.node &&
          current.end === gs &&
          current.joined &&
          isJoinedScriptChar(text.charCodeAt(gs)) &&
          current.count < 16;
        if (
          joined ||
          (current &&
            current.node === seg.node &&
            current.end === gs &&
            (current.count < plan.unitSize ||
              (plan.unitSize > 1 &&
                current.count < plan.unitSize * 2 &&
                continuesWord(text, gs))))
        ) {
          current.end = ge;
          current.count++;
          if (joined) current.joined = true;
          return;
        }
        current = {
          node: seg.node,
          entry,
          start: gs,
          end: ge,
          count: 1,
          joined: isJoinedScriptChar(text.charCodeAt(gs)),
        };
        // Keep only the newest visible units. The discarded prefix still
        // contributes to wave timing and must never be replayed on rebuild.
        const slot = count++ % itemLimit;
        const old = units[slot];
        if (old?.entry) {
          old.entry.emittedEnd = Math.max(old.entry.emittedEnd,old.end);
          old.entry.tailItem = null;
        }
        units[slot] = current;
      });
    }
    const skipped = count - units.length;
    stats.units += count;
    stats.dropped += skipped;
    let cursor = Math.max(now, state.waveAt) + skipped * spacing;
    let lastBorn = cursor - spacing;
    for (let i = skipped; i < count; i++) {
      const unit = units[i % itemLimit];
      let range;
      try {
        range = createRange(unit.node, unit.start, unit.end);
      } catch {
        continue;
      }
      const item = {
        range,
        node: unit.node,
        start: unit.start,
        end: unit.end,
        born: cursor,
        duration,
        bucket: -1,
      };
      stats.ranges++;
      state.items.push(item);
      const entry = unit.entry;
      if (entry) {
        entry.emittedEnd = unit.end;
        entry.tailItem = item;
      }
      lastBorn = cursor;
      cursor += spacing * (1 + revealBeat(unit.node.nodeValue?.slice(unit.start, unit.end) || ""));
    }

    // The wave never queues behind the text: when the schedule runs further ahead
    // than the catch-up window, it is compressed as a whole, which keeps the
    // spacing between units proportional instead of dropping any of them.
    const catchupWindow = paced ? 55 : pressureLevel >= 2 ? 80 : pressureLevel >= 1 ? 140 : FADE_CATCHUP_MS;
    if (lastBorn > now + catchupWindow) {
      stats.compressions++;
      const scale = catchupWindow / (lastBorn - now);
      for (let head = 0; head < state.items.length; head++) {
        const item = state.items[head];
        if (item.born > now) item.born = now + (item.born - now) * scale;
      }
      state.waveAt = now + catchupWindow + spacing;
    } else {
      state.waveAt = cursor;
    }


    const live = state.items.length;
    if (live > itemLimit) {
      const dropped = state.items.splice(0, live - itemLimit);
      for (const item of dropped) retire(state, item);
      stats.dropped += dropped.length;
    }

    if (state.items.length > 0) {
      dirtyPaint = true;
      registerBuckets();
      mountFadeStyle();
      schedulePaint();
    }
    return state.items.length;
  }

  function sortByDocumentOrder(list) {
    list.sort((a, b) => {
      if (a.node === b.node) return a.from - b.from;
      if (typeof a.node.compareDocumentPosition !== "function") return 0;
      const rel = a.node.compareDocumentPosition(b.node);
      return rel & POSITION_PRECEDING ? 1 : -1;
    });
  }

  function setBackpressure(level) {
    pressureLevel = Number.isFinite(level) ? Math.max(0, level) : 0;
    if (pressureLevel >= 2) {
      disabled = true;
      clearAll();
    } else if (disabled && pressureLevel === 0) {
      disabled = false;
    }
  }

  function dispose() {
    disposed = true;
    clearAll();
  }

  return {
    supported,
    acceptsEdits: () => !disabled && !disposed,
    ingest,
    syncRoot,
    clearRoot,
    clearAll,
    setBackpressure,
    // Adaptive load is distinct from an explicit emergency stop.
    setFrameLoad(level) {
      pressureLevel = level >= 2 ? 2 : level >= 1 ? 1 : 0;
    },
    dispose,
    snapshot: () => ({
      supported,
      disposed,
      pendingRoots: edits.size,
      activeRoots: roots.size,
      disabled,
      items: [...roots.values()].reduce((n, s) => n + s.items.length, 0),
      stats: { ...stats },
      reveal: [...roots.values()].map((s) => ({
        rate: s.speedEma,
        waveAt: s.waveAt,
        settling: s.settling,
        items: s.items.length,
      }))[0] || null,
    }),
  };
}
