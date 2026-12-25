// Randomised state sequences against the real stream controller.
//
// Every hand-written test in this suite picks one shape and checks it. The
// controller's reconcile paths are a cross product instead: append, truncate,
// same-length rewrite, shrinking rewrite, growing rewrite, a batch that touches
// several nodes, a node that leaves the tree and comes back, and a settle in the
// middle of any of them. A seeded generator walks that cross product and the
// invariants are asserted after every single step, so a leak or a stale range
// cannot hide behind a shape nobody wrote down.
//
// The seed is fixed, so a failure is reproducible: rerun with CS_SEED=<n> to
// replay it, or with a different seed to explore further.

import test from "node:test";
import assert from "node:assert/strict";

import { createStreamFadeController } from "../../src/engine/streamFade.js";
import { makeDoc, buildReply, createHarness } from "../../tools/bench/stream-fixture.mjs";

// A cluster pool that reaches every branch of the segmenter: plain CJK, a Lao
// AM, a combining mark, a ZWJ sequence, a flag pair, a Thai vowel and a CRLF.
const CLUSTERS = ["字", "🙂", "ຳ", "e\u0301", "👨‍👩‍👧", "\u{1F1E8}\u{1F1F3}", "ก", "\r\n", "ab", "汉"];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STEPS = Number(process.env.CS_STEPS || 400);
const SEEDS = (process.env.CS_SEED ? [Number(process.env.CS_SEED)] : [20260, 7, 4242]);

function reachRoot(node, root) {
  let cur = node;
  while (cur) {
    if (cur === root) return true;
    cur = cur.parentElement;
  }
  return false;
}

/** Every range the registry holds must still be over live text inside the root. */
function assertRegistrySane(registry, root, label) {
  let ranges = 0;
  for (const [name, highlight] of registry) {
    assert.ok(highlight instanceof Set, `${label}: ${name} is a highlight set`);
    for (const range of highlight) {
      ranges++;
      const node = range.startContainer;
      assert.equal(range.endContainer, node, `${label}: a range spans two nodes`);
      assert.ok(node && node.nodeType === 3, `${label}: a range does not start in a text node`);
      assert.ok(reachRoot(node, root), `${label}: a range is painted over a detached node`);
      assert.ok(range.startOffset >= 0, `${label}: negative start offset`);
      assert.ok(
        range.endOffset <= node.nodeValue.length,
        `${label}: a range ends at ${range.endOffset} past a node of ${node.nodeValue.length}`,
      );
      assert.ok(range.startOffset < range.endOffset, `${label}: an empty range is registered`);
    }
  }
  return ranges;
}

for (const seed of SEEDS) {
  test(`randomised stream sequences hold their invariants (seed ${seed})`, () => {
    const rand = mulberry32(seed);
    const pick = (list) => list[Math.floor(rand() * list.length)];
    const doc = makeDoc();
    const { root, tails } = buildReply(doc, 6, 24);
    const registry = new Map();
    const harness = createHarness(createStreamFadeController, doc, registry);
    const live = new Set(tails);
    const detached = [];
    const used = new Map();

    const step = (kind, fn) => {
      used.set(kind, (used.get(kind) || 0) + 1);
      fn();
      harness.sync(root);
      assertRegistrySane(registry, root, `seed ${seed} after ${kind}`);
    };

    harness.sync(root);
    for (let i = 0; i < STEPS; i++) {
      const kind = pick([
        "append",
        "append",
        "append",
        "truncate",
        "rewrite-same",
        "rewrite-shorter",
        "rewrite-longer",
        "detach",
        "reinsert",
        "new-block",
        "insert-before-tail",
        "move-node",
        "settle",
      ]);
      if (kind === "append") {
        step(kind, () => {
          const node = pick([...live]);
          node.nodeValue += pick(CLUSTERS).repeat(1 + Math.floor(rand() * 3));
        });
      } else if (kind === "truncate") {
        step(kind, () => {
          const node = pick([...live]);
          const cut = 1 + Math.floor(rand() * 4);
          node.nodeValue = node.nodeValue.slice(0, Math.max(0, node.nodeValue.length - cut));
        });
      } else if (kind === "rewrite-same") {
        step(kind, () => {
          const node = pick([...live]);
          node.nodeValue = "改".repeat(node.nodeValue.length);
        });
      } else if (kind === "rewrite-shorter") {
        step(kind, () => {
          const node = pick([...live]);
          node.nodeValue = node.nodeValue.slice(0, Math.floor(node.nodeValue.length / 2));
        });
      } else if (kind === "rewrite-longer") {
        step(kind, () => {
          const node = pick([...live]);
          node.nodeValue += pick(CLUSTERS);
        });
      } else if (kind === "detach") {
        const node = pick([...live]);
        step(kind, () => {
          const parent = node.parentElement;
          parent.children = parent.children.filter((child) => child !== node);
          node.parentElement = null;
          node.isConnected = false;
          doc.version++;
          live.delete(node);
          detached.push(node);
        });
      } else if (kind === "reinsert") {
        step(kind, () => {
          const node = detached.pop();
          if (!node) return;
          root.appendChild(node);
          node.isConnected = true;
          live.add(node);
        });
      } else if (kind === "new-block") {
        step(kind, () => {
          const p = doc.createElement("p");
          const t = doc.createTextNode(pick(CLUSTERS));
          p.appendChild(t);
          root.appendChild(p);
          live.add(t);
        });
      } else if (kind === "insert-before-tail") {
        step(kind, () => {
          const p = doc.createElement("p");
          const t = doc.createTextNode(pick(CLUSTERS));
          p.appendChild(t);
          p.parentElement = root;
          root.children.splice(Math.max(0, root.children.length - 1), 0, p);
          p.isConnected = root.isConnected;
          t.isConnected = root.isConnected;
          doc.version++;
          live.add(t);
        });
      } else if (kind === "move-node") {
        step(kind, () => {
          if (root.children.length < 2) return;
          const idx = Math.floor(rand() * (root.children.length - 1));
          const [moved] = root.children.splice(idx, 1);
          root.children.push(moved);
          doc.version++;
        });
      } else {
        // Settle: run the clock far past every duration and drain the frames.
        step(kind, () => {
          for (let k = 0; k < 120; k++) harness.sync(root);
        });
        const left = assertRegistrySane(registry, root, `seed ${seed} after settle`);
        assert.equal(left, 0, `seed ${seed}: ${left} ranges survived a full settle`);
      }
    }

    // The generator has to have reached every branch, or the run proves nothing.
    for (const kind of ["append", "truncate", "rewrite-same", "rewrite-shorter", "rewrite-longer", "detach", "new-block", "insert-before-tail", "move-node", "settle"]) {
      assert.ok(used.get(kind) > 0, `seed ${seed} never produced ${kind}`);
    }

    harness.controller.dispose();
    assert.equal(registry.size, 0, `seed ${seed}: the registry outlived the controller`);
    assert.equal(harness.controller.snapshot().disposed, true);
  });
}

test("the same seed replays the same sequence", () => {
  const run = (seed) => {
    const rand = mulberry32(seed);
    const out = [];
    for (let i = 0; i < 50; i++) out.push(Math.floor(rand() * 1000));
    return out.join(",");
  };
  assert.equal(run(20260), run(20260));
  assert.notEqual(run(20260), run(20261));
});
