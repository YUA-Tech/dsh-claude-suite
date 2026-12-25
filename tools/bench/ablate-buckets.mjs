// Controlled ablation of the highlight-bucket writes.
//
// The streaming benchmark (tools/bench/bench-stream.mjs) reports how many times a range is
// added to or removed from a highlight bucket. That number is large — roughly one
// write per active unit per frame — so this asks where it comes from and what each
// part of it costs, by running variants of the engine that have one behaviour
// switched off. The variants exist only in memory: the shipped source is read, a
// copy is patched, and the copy is loaded from a data: URL.
//
// This is an attribution, not a proposal. A variant that is faster because it
// fades less text, or because it stops moving ranges, is measuring the cost of
// the thing it removed, not a better design.

import fs from 'node:fs';
import { loadControllerFromSource, scenario } from './stream-fixture.mjs';

// Inline the timing module only in memory so variants can change its constants.
const SOURCE = fs.readFileSync('src/engine/streamFade.js', 'utf8')
  .replace('export * from "./revealTiming.js";', '')
  .replace(/import \{[^}]+\} from "\.\/revealTiming\.js";/,
    () => fs.readFileSync('src/engine/revealTiming.js', 'utf8'));
const ROUNDS = 41;

const VARIANTS = [
  {
    key: 'current',
    note: 'the shipped engine',
    patch: null,
  },
  {
    key: 'no-move',
    note: 'a range never leaves the bucket it was born in, so the fade stops moving',
    patch: [['if (bucketIdx !== item.bucket) {', 'if (item.bucket < 0) {']],
  },
  {
    key: 'no-settle-drop',
    note: 'settled ranges are not removed from their bucket',
    patch: [
      ['  function retire(state, item) {\n    dropFromBucket(item);\n', '  function retire(state, item) {\n    /* ablation */\n'],
    ],
  },
  {
    key: 'unit-min-2',
    note: 'at least two graphemes per reveal unit instead of one',
    patch: [
      ['const unitSize = Math.max(1, Math.ceil(count / maxUnits));', 'const unitSize = Math.max(2, Math.ceil(count / maxUnits));'],
    ],
  },
  {
    key: 'no-stats',
    note: 'the fine-grained counters and the per-paint name tracker are removed',
    patch: [
      ['    touchBucket(item.bucket);\n', ''],
      ['          touchBucket(bucketIdx);\n', ''],
      ['    stats.bucketDrops++;\n', ''],
      ['          stats.bucketAdds++;\n', ''],
      ['    touched.fill(0);\n    touchedCount = 0;', ''],
      ['    stats.bucketNames += touchedCount;\n    if (touchedCount > stats.bucketNamesMax) stats.bucketNamesMax = touchedCount;\n', ''],
    ],
  },
  {
    key: 'buckets-16',
    note: 'sixteen opacity buckets instead of thirty-two',
    patch: [['export const FADE_BUCKETS = 32;', 'export const FADE_BUCKETS = 16;']],
  },
];

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

const controllers = [];
for (const variant of VARIANTS) {
  let source = SOURCE;
  if (variant.patch) {
    for (const [from, to] of variant.patch) {
      if (!source.includes(from)) throw new Error(`${variant.key}: patch target not found: ${from}`);
      source = source.replace(from, to);
    }
  }
  controllers.push(await loadControllerFromSource(source));
}

const samples = VARIANTS.map(() => []);
const last = VARIANTS.map(() => null);
for (let round = 0; round < ROUNDS; round++) {
  // Rotate the order so warm-up and machine load hit every variant equally.
  const order = VARIANTS.map((_, i) => (i + round) % VARIANTS.length);
  for (const index of order) {
    const result = scenario(controllers[index]);
    if (round >= 2) samples[index].push(result.elapsed);
    last[index] = result;
  }
}

const base = median(samples[0]);
const rows = VARIANTS.map((variant, i) => {
  const ms = median(samples[i]);
  const stats = last[i].snap?.stats || {};
  return {
    key: variant.key,
    note: variant.note,
    ms: Number(ms.toFixed(2)),
    vsCurrent: i === 0 ? null : Number((100 * (1 - ms / base)).toFixed(2)),
    bucketWrites: stats.bucketWrites ?? null,
    bucketAdds: stats.bucketAdds ?? null,
    bucketDrops: stats.bucketDrops ?? null,
    namesPerPaint: stats.paints ? Number((stats.bucketNames / stats.paints).toFixed(2)) : null,
    namesMax: stats.bucketNamesMax ?? null,
    units: stats.units ?? null,
    ranges: stats.ranges ?? null,
    fadedChars: last[i].chars,
  };
});

const report = {
  scenario: 'the paired benchmark fixture: 1200 appends of 5 characters, one paint each',
  rounds: ROUNDS - 2,
  rows,
};
fs.writeFileSync('ablation-buckets.json', JSON.stringify(report, null, 2) + '\n');
console.log(report);
