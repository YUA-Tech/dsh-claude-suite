// The synthetic streaming reply and the mini-DOM it runs on, shared by the paired
// benchmark and the bucket ablation so the two measure the same thing.
//
// The fixture isolates scanning and painting cost; it is not a frame-rate claim.

import { performance } from 'node:perf_hooks';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

class Node {
  constructor(nodeType, name, doc) {
    this.nodeType = nodeType;
    this.tagName = nodeType === 1 ? String(name).toUpperCase() : null;
    this.nodeValue = nodeType === 3 ? name : null;
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = doc;
    this.isConnected = false;
    this.attrs = new Map();
  }
  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    if (this.isConnected) mark(child, true);
    this.ownerDocument.version++;
    return child;
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  closest() { return null; }
  contains(node) { let cur = node; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; }
  matches(selector) {
    if (this.nodeType !== 1) return false;
    return String(selector).split(',').map((s) => s.trim().toLowerCase()).includes(String(this.tagName).toLowerCase());
  }
  compareDocumentPosition(other) {
    // DOCUMENT_POSITION_* bits: FOLLOWING=4, PRECEDING=2, CONTAINS=8, CONTAINED_BY=16.
    if (this.contains(other)) return 8 | 16;
    if (other.contains(this)) return 2 | 4;
    return indexOf(this) < indexOf(other) ? 4 : 2;
  }
}

function indexOf(node) {
  let index = 0;
  let cur = node;
  while (cur.parentElement) {
    index += cur.parentElement.children.indexOf(cur);
    cur = cur.parentElement;
  }
  return index;
}

function mark(node, on) {
  node.isConnected = on;
  for (const child of node.children) mark(child, on);
}

export function makeDoc() {
  const doc = {
    visibilityState: 'visible',
    documentElement: { getAttribute: () => '', setAttribute() {} },
    head: { appendChild() {} },
    version: 0,
  };
  doc.createElement = (tag) => new Node(1, tag, doc);
  doc.createTextNode = (text) => new Node(3, text, doc);
  doc.createTreeWalker = (root, whatToShow, filter) => {
    const accepted = [];
    const visit = (node, isRoot) => {
      const show = node.nodeType === 1 ? whatToShow & 1 : whatToShow & 4;
      let take = show !== 0;
      let rejected = false;
      if (take && filter && !isRoot) {
        const verdict = filter.acceptNode(node);
        if (verdict === 2) { rejected = true; take = false; }
        else if (verdict !== 1) take = false;
      }
      if (take && !isRoot) accepted.push(node);
      if (!rejected) for (const child of node.children) visit(child, false);
    };
    // Live traversal: the accepted list is rebuilt per step so nodes appended
    // after the walker was created are still reachable, like the real DOM.
    // A real TreeWalker step is O(1) amortised, so the order is cached and only
    // rebuilt when the tree structure changes — otherwise the harness itself,
    // not the code under test, would dominate the numbers.
    let cachedVersion = -1;
    const collect = () => {
      if (cachedVersion === doc.version) return accepted;
      accepted.length = 0;
      visit(root, true);
      cachedVersion = doc.version;
      return accepted;
    };
    collect();
    return {
      currentNode: root,
      nextNode() {
        const order = collect();
        const from = order.indexOf(this.currentNode);
        const next = order[from + 1] ?? null;
        if (next) this.currentNode = next;
        return next;
      },
    };
  };
  doc.createRange = () => {
    const range = { startContainer: null, endContainer: null, startOffset: 0, endOffset: 0 };
    range.setStart = (n, o) => { range.startContainer = n; range.startOffset = o; };
    range.setEnd = (n, o) => { range.endContainer = n; range.endOffset = o; };
    return range;
  };
  return doc;
}

export async function loadController(root) {
  const mod = await import(pathToFileURL(path.resolve(root, 'engine/streamFade.js')).href);
  return mod.createStreamFadeController;
}

export function buildReply(doc, paragraphs, perParagraph) {
  const root = doc.createElement('div');
  root.setAttribute('data-streaming', '');
  mark(root, true);
  const tails = [];
  for (let i = 0; i < paragraphs; i++) {
    if (i === Math.floor(paragraphs / 2)) {
      const pre = doc.createElement('pre');
      const code = doc.createElement('code');
      const text = doc.createTextNode('const streaming = true;'.repeat(8));
      code.appendChild(text);
      pre.appendChild(code);
      root.appendChild(pre);
      mark(pre, true);
    }
    const p = doc.createElement('p');
    const t = doc.createTextNode('段'.repeat(perParagraph));
    p.appendChild(t);
    root.appendChild(p);
    mark(p, true);
    tails.push(t);
  }
  return { root, tails };
}

export function createHarness(createController, doc, registry) {
  let now = 1000;
  class FakeHighlight extends Set {}
  const scheduled = [];
  const controller = createController({
    env: { document: doc, CSS: { highlights: registry }, Highlight: FakeHighlight, performance: { now: () => now } },
    cse: { schedule: (fn) => { scheduled.push(fn); return scheduled.length; }, cancel: () => {} },
    studio: { blocked: () => false, speed: () => 1 },
    media: { matches: () => false },
  });
  return {
    controller,
    appendBurst(root, target, chunk) {
      now += 16;
      for (const char of chunk) {
        const oldValue = target.nodeValue;
        target.nodeValue += char;
        controller.ingest(root, [{ type: 'characterData', target, oldValue }]);
      }
      scheduled.shift()?.();
    },
    sync(root, hint) {
      now += 16;
      controller.syncRoot(root, now, hint);
      // Drain one paint so the frame cost is part of the measurement, like the host.
      const fn = scheduled.shift();
      if (fn) fn();
    },
  };
}

export function scenario(createController, { burst = false } = {}) {
  const doc = makeDoc();
  // A long reply: 240 paragraphs of 60 characters plus a code block.
  const { root, tails } = buildReply(doc, 240, 60);
  const registry = new Map();
  const harness = createHarness(createController, doc, registry);
  const started = performance.now();
  // Draft opens, then the model appends 5 characters per tick to the last block,
  // opening a new paragraph every 20 ticks — the real streaming shape.
  harness.sync(root);
  let tail = tails[tails.length - 1];
  for (let i = 0; i < 1200; i++) {
    if (i % 20 === 19) {
      const p = doc.createElement('p');
      const t = doc.createTextNode('');
      p.appendChild(t);
      root.appendChild(p);
      mark(p, true);
      tail = t;
      harness.sync(root, p);
      continue;
    }
    if (burst) {
      harness.appendBurst(root, tail, '新增六个字');
    } else {
      tail.nodeValue += '新增六个字';
      harness.sync(root, tail);
    }
  }
  const elapsed = performance.now() - started;
  // Two numbers, because they answer different questions. The range count is the
  // per-frame cost driver; the covered characters are the fairness check — a run
  // that fades less text is not a faster run. This tree merges graphemes into
  // reveal units when the text arrives faster than the wave can show it, so the
  // range count is allowed to differ while the covered text must not.
  let ranges = 0;
  let chars = 0;
  for (const highlight of registry.values()) {
    ranges += highlight.size;
    for (const range of highlight) chars += range.endOffset - range.startOffset;
  }
  harness.controller.dispose();
  return { elapsed, ranges, chars, snap: harness.controller.snapshot?.() || null };
}

// The same controller, loaded from patched source instead of from disk. The
// ablation needs variants of the engine that must never reach the shipped tree,
// and a data: URL keeps them in memory.
export async function loadControllerFromSource(source) {
  source = source.replaceAll('"./', '"' + new URL('../../src/engine/', import.meta.url).href);
  const url = 'data:text/javascript;base64,' + Buffer.from(source, 'utf8').toString('base64');
  const mod = await import(url);
  return mod.createStreamFadeController;
}
