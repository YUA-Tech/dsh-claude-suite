// Repeated sessions against the real stream controller, measured three ways:
// what the controller still owns, what the highlight registry still holds, and
// how much heap survives a collection once the session is over.
//
// `--expose-gc` is used only to make the retained-heap samples comparable
// between rounds; it does not hide a leak, because the leak would show up as a
// slope across rounds rather than as one noisy sample.
//
//   node --expose-gc tools/bench/soak-stream.mjs [--rounds 40] [--appends 400]

import { performance } from "node:perf_hooks";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";

import { makeDoc, buildReply } from "./stream-fixture.mjs";

const args = process.argv.slice(2);
const numberArg = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 ? Number(args[at + 1]) : fallback;
};
const ROUNDS = numberArg("--rounds", 40);
const APPENDS = numberArg("--appends", 400);
const PARAGRAPHS = 40;

const mod = await import(
  pathToFileURL(path.resolve(import.meta.dirname, "../../src/engine/streamFade.js")).href
);
const createController = mod.createStreamFadeController;

function mark(node, on) {
  node.isConnected = on;
  for (const child of node.children) mark(child, on);
}

function session({ switchRoot }) {
  const doc = makeDoc();
  let rangesCreated = 0;
  const createRange = doc.createRange;
  doc.createRange = () => {
    rangesCreated += 1;
    return createRange();
  };
  const registry = new Map();
  let now = 1000;
  const scheduled = [];
  const controller = createController({
    env: {
      document: doc,
      CSS: { highlights: registry },
      Highlight: class extends Set {},
      performance: { now: () => now },
    },
    cse: {
      schedule: (fn) => {
        scheduled.push(fn);
        return scheduled.length;
      },
      cancel: () => {},
    },
    studio: { blocked: () => false, speed: () => 1 },
    media: { matches: () => false },
  });

  const { root, tails } = buildReply(doc, PARAGRAPHS, 60);
  const sync = (hint) => {
    now += 16;
    controller.syncRoot(root, now, hint);
    const fn = scheduled.shift();
    if (fn) fn();
  };
  sync();
  let tail = tails[tails.length - 1];
  for (let i = 0; i < APPENDS; i++) {
    if (i % 20 === 19) {
      const p = doc.createElement("p");
      const t = doc.createTextNode("");
      p.appendChild(t);
      root.appendChild(p);
      mark(p, true);
      tail = t;
      sync(p);
      continue;
    }
    tail.nodeValue += "新增六个字";
    sync(tail);
  }

  // A session switch: the pane is torn down and a new one takes its place, with
  // no dispose in between — the shape the driver sees when a conversation is
  // replaced while another pane is still streaming.
  let afterSwitch = null;
  if (switchRoot) {
    mark(root, false);
    const next = buildReply(doc, PARAGRAPHS, 60);
    controller.syncRoot(next.root, (now += 16));
    const fn = scheduled.shift();
    if (fn) fn();
    afterSwitch = controller.snapshot();
    controller.dispose();
  } else {
    controller.dispose();
  }

  let rangesLeft = 0;
  for (const highlight of registry.values()) rangesLeft += highlight.size;
  return {
    rangesCreated,
    rangesLeft,
    registryNames: registry.size,
    activeRoots: afterSwitch ? afterSwitch.activeRoots : 0,
    disposed: controller.snapshot().disposed,
  };
}

const samples = [];
const collect = () => {
  if (typeof globalThis.gc === "function") {
    globalThis.gc();
    globalThis.gc();
  }
  return process.memoryUsage().heapUsed;
};

const baseline = collect();
for (let round = 0; round < ROUNDS; round++) {
  const started = performance.now();
  const plain = session({ switchRoot: false });
  const switched = session({ switchRoot: true });
  const ms = performance.now() - started;
  // Only the numbers are kept: a retained stats object per round would be the
  // harness's own growth, and the measurement is supposed to be the controller's.
  samples.push({
    round,
    ms,
    heapUsed: collect(),
    plain: {
      rangesCreated: plain.rangesCreated,
      rangesLeft: plain.rangesLeft,
      registryNames: plain.registryNames,
      disposed: plain.disposed,
    },
    switched: {
      rangesCreated: switched.rangesCreated,
      rangesLeft: switched.rangesLeft,
      registryNames: switched.registryNames,
      activeRoots: switched.activeRoots,
      disposed: switched.disposed,
    },
  });
}

const first = samples[0];
const last = samples[samples.length - 1];
const growthPerRound = (last.heapUsed - first.heapUsed) / Math.max(1, samples.length - 1);
const report = {
  rounds: ROUNDS,
  appends: APPENDS,
  paragraphs: PARAGRAPHS,
  gcExposed: typeof globalThis.gc === "function",
  baselineHeap: baseline,
  firstHeap: first.heapUsed,
  lastHeap: last.heapUsed,
  growthBytesPerRound: Math.round(growthPerRound),
  medianMs: samples.map((s) => s.ms).sort((a, b) => a - b)[Math.floor(samples.length / 2)],
  leakedRanges: samples.reduce((n, s) => n + s.plain.rangesLeft + s.switched.rangesLeft, 0),
  leakedRegistryNames: samples.reduce(
    (n, s) => n + s.plain.registryNames + s.switched.registryNames,
    0,
  ),
  rootsAfterSwitch: last.switched.activeRoots,
  disposedEverywhere: samples.every((s) => s.plain.disposed && s.switched.disposed),
  samples: samples.map((s) => ({
    round: s.round,
    heapUsed: s.heapUsed,
    ms: Math.round(s.ms * 100) / 100,
    rangesCreated: s.plain.rangesCreated + s.switched.rangesCreated,
    rangesLeft: s.plain.rangesLeft + s.switched.rangesLeft,
  })),
};

writeFileSync("soak-stream.json", JSON.stringify(report, null, 2) + "\n");
console.log(
  JSON.stringify(
    {
      rounds: report.rounds,
      gcExposed: report.gcExposed,
      firstHeapMB: (report.firstHeap / 1048576).toFixed(2),
      lastHeapMB: (report.lastHeap / 1048576).toFixed(2),
      growthBytesPerRound: report.growthBytesPerRound,
      medianMs: report.medianMs.toFixed(2),
      leakedRanges: report.leakedRanges,
      leakedRegistryNames: report.leakedRegistryNames,
      rootsAfterSwitch: report.rootsAfterSwitch,
      disposedEverywhere: report.disposedEverywhere,
    },
    null,
    2,
  ),
);
