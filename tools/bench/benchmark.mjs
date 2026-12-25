import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const beforeArg = process.argv[2];
const before = beforeArg;
const after = "src";
const hasBefore =
  before && fs.existsSync(path.resolve(before, "engine/cse.js"));
if (beforeArg && !hasBefore) {
  throw new Error(`baseline tree not found at ${before}`);
}
async function fixture(root) {
  const mod = async (k) =>
    (await import(pathToFileURL(path.resolve(root, k + ".js")))).default;
  const common = (await mod("engine/common"))(),
    pose = (await mod("engine/pose"))(common);
  const studio = (await mod("features/createStudio"))()();
  const motion = (await mod("engine/motion"))(
    studio,
    common,
    pose,
    (await mod("engine/compositor"))(),
    (await mod("engine/layers"))(),
  );
  const api = (await mod("engine/cse"))(
    (await mod("engine/geometry"))(),
    (await mod("engine/guard"))(),
    motion,
    (await mod("engine/resources"))(),
    (await mod("engine/style"))(),
  );
  let run,
    deliver,
    closest = 0,
    delivered = 0,
    stamp = 0;
  const env = {
    performance,
    console,
    document: { body: {} },
    requestAnimationFrame(f) {
      run = f;
      return 1;
    },
    cancelAnimationFrame() {},
    MutationObserver: class {
      constructor(fn) {
        deliver = fn;
      }
      observe() {}
      disconnect() {}
    },
  };
  const cse = api.createCse(env);
  cse.start({}, "quality");
  const bus = (await mod("engine/domBus"))(
    api,
    (await mod("engine/selectors"))(common),
  ).createDomBus(env, cse);
  bus.subscribe(
    () => true,
    (r) => (delivered += r.length),
    "characterData",
  );
  const parent = {
      closest() {
        closest++;
        return null;
      },
    },
    target = { nodeType: 3, parentElement: parent };
  function noop() {}
  function frames(n) {
    for (let i = 0; i < n; i++) {
      cse.schedule(noop);
      run((stamp += i % 3 === 0 ? 16.65 : 16.68));
    }
  }
  function text(n) {
    for (let i = 0; i < n; i++)
      deliver(
        Array.from({ length: 50 }, () => ({ type: "characterData", target })),
      );
  }
  text(200);
  assert.equal(delivered, 10000);
  const {
    paintMatrix: Re,
    flashEase: fe,
    entranceEase: T,
  } = await import(
    pathToFileURL(path.resolve(root, "features/effortMatrix.js"))
  );
  let reads = 0,
    paints = 0,
    time = 0;
  const ctx = {
      clearRect() {},
      fillRect() {
        paints++;
      },
    },
    canvas = {
      isConnected: true,
      getContext: () => ctx,
      get clientWidth() {
        reads++;
        return 272;
      },
      ownerDocument: {},
    };
  const state = { width: 272 },
    win = { devicePixelRatio: 1.5, performance: { now: () => time } };
  function matrix(n) {
    for (let i = 0; i < n; i++) {
      time = ((i % 195) * 1000) / 30;
      Re(canvas, {}, true, 0, state, win, false);
    }
  }
  matrix(195);
  return {
    frames,
    text,
    matrix,
    fe,
    T,
    info: { closest, delivered, reads, paints },
    stop: cse.stop,
  };
}
const b = await fixture(after);
if (!hasBefore) {
  console.log("counters (standalone)", b.info);
  const results = { after: b.info };
  for (const [name, n] of [
    ["frames", 30000],
    ["text", 600],
    ["matrix", 390],
  ]) {
    const times = [];
    for (let i = 0; i < 13; i++) {
      const start = performance.now();
      b[name](n);
      const elapsed = performance.now() - start;
      if (i >= 2) times.push(elapsed);
    }
    const newMs = times.sort((x, y) => x - y)[5];
    results[name] = { n, newMs };
    console.log(name, results[name]);
  }
  b.stop();
  fs.writeFileSync("benchmark.json", JSON.stringify(results, null, 2));
  process.exit(0);
}
const a = await fixture(before);
console.log("counters", a.info, b.info);
assert.equal(a.info.paints, b.info.paints);
let max = 0;
for (const k of ["fe", "T"])
  for (let i = 0; i <= 10000; i++)
    max = Math.max(max, Math.abs(a[k](i / 10000) - b[k](i / 10000)));
console.log("maximum easing deviation", max);
assert(max < 0.001);
const results = { before: a.info, after: b.info, max };
for (const [name, n] of [
  ["frames", 30000],
  ["text", 600],
  ["matrix", 390],
]) {
  const times = [[], []];
  for (let i = 0; i < 13; i++)
    for (const j of [i % 2, 1 - (i % 2)]) {
      const fn = [a, b][j][name];
      const start = performance.now();
      fn(n);
      const elapsed = performance.now() - start;
      if (i >= 2) times[j].push(elapsed);
    }
  const [oldMs, newMs] = times.map((t) => t.sort((a, b) => a - b)[5]);
  results[name] = { n, oldMs, newMs, reduction: 100 * (1 - newMs / oldMs) };
  console.log(name, results[name]);
}
a.stop();
b.stop();
fs.writeFileSync("benchmark.json", JSON.stringify(results, null, 2));
