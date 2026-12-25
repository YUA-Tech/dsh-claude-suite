import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { loadController, scenario } from './stream-fixture.mjs';

const controller = await loadController('src');
function measure(burst) {
  const run = () => scenario(controller, { burst });
  const reference = run();
  const scan = reference.snap.stats;
  assert.ok(reference.chars > 0 && reference.ranges > 0);
  assert.equal(scan.graphemes, 5700);
  assert.equal(scan.dropped, 0);
  if (burst) assert.equal(scan.mergedEdits, 4560);
  run();
  const samples = [];
  for (let round = 0; round < 23; round++) {
    const sample = run();
    assert.equal(sample.chars, reference.chars);
    assert.equal(sample.ranges, reference.ranges);
    assert.deepEqual(sample.snap.stats, scan);
    samples.push(sample.elapsed);
  }
  samples.sort((a, b) => a - b);
  return {
    rounds: samples.length, medianMs: samples[11], p95Ms: samples[21],
    fadedChars: reference.chars, fadedRanges: reference.ranges, scan,
  };
}
const report = { ...measure(false), burst: measure(true) };
writeFileSync('benchmark-stream.json', JSON.stringify(report, null, 2) + '\n');
console.log(report);
