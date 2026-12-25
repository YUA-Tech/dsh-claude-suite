// Targeted mutation check for the retained suite.
//
// A test that cannot fail is not a test. Each entry below reintroduces one real
// defect — most of them defects this project actually shipped or nearly shipped —
// and the retained core suite must notice it.
//
// The rules this script holds itself to:
//
//   1. A baseline run happens first. If the suite is not green before any
//      mutation, nothing is counted: a mutation "caught" by an already-broken
//      suite proves nothing.
//   2. A mutation is only counted when it was really applied: the file is read
//      back and must contain the replacement and differ from the original. An
//      unapplied mutation is reported as skipped, never as a success.
//   3. Failures that already existed in the baseline are subtracted, and a run
//      that crashed or timed out is reported as an environment error rather than
//      as a catch.
//   4. The mutation has to fail a test that is *about* it. Each entry names the
//      tests it expects to break; a run that fails only unrelated tests is
//      reported as unexpected, not as a catch.
//   5. Every file is restored — on success, on a thrown error, and on Ctrl-C or a
//      signal — and the restore is verified against the original bytes.
//
//   node tools/bench/mutation-check.mjs            # all mutations
//   node tools/bench/mutation-check.mjs settle     # a subset, by name fragment
//
// Development only; this is not part of the published package.

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../..", import.meta.url));
const LAYER_LABEL = "test/core/*.test.mjs";
const coreTestFiles = readdirSync(path.join(root, "test/core"))
  .filter((f) => f.endsWith(".test.mjs"))
  .sort()
  .map((f) => path.join("test", "core", f));
const LAYER = ["--test", ...coreTestFiles];

const MUTATIONS = [
  {
    name: "settle-drop",
    why: "the fade head would sit in its bucket and stall the reveal",
    file: "src/engine/streamFade.js",
    from: "        dropFromBucket(items[state.head]);",
    to: "        /* mutation: no settle drop */",
    expect: ["randomised stream sequences hold their invariants"],
  },
  {
    name: "disposed-guard",
    why: "a disposed instance would keep animating and writing to the host",
    file: "src/engine/streamFade.js",
    from: "    if (disposed || !supported || disabled || env.__CS_FADE_OFF__ === true) return false;",
    to: "    if (!supported || disabled || env.__CS_FADE_OFF__ === true) return false;",
    expect: ["a disposed controller stays inert"],
  },
  {
    name: "detached-sweep",
    why: "roots the host replaced would keep their buckets, observers and elements",
    file: "src/engine/streamFade.js",
    from: "    sweepDetachedRoots();",
    to: "    /* mutation: no detached sweep */",
    expect: ["a root that left the document is released"],
  },
  {
    name: "cancel-noop",
    why: "a superseded frame loop would keep running against a cancelled task",
    file: "src/engine/cse.js",
    from: "    function cancel(we) {\n      const Me = d.get(we),",
    to: "    function cancel(we) {\n      return;\n      const Me = d.get(we),",
    expect: ["a cancelled task never runs"],
  },
  {
    name: "bucket-index",
    why: "the ramp would be mis-indexed and the tail of the fade would never be painted",
    file: "src/engine/revealTiming.js",
    from: "Math.floor(p * FADE_BUCKETS)",
    to: "Math.floor(p * (FADE_BUCKETS - 1))",
    expect: ["bucketFor indexes the timeline"],
  },
  {
    name: "geometry-freeze",
    why: "the icon would snap to its start shape instead of interpolating",
    file: "src/engine/iconMorph.js",
    from: "  const k = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 1;",
    to: "  const k = 0;",
    expect: ["endpoints are exact", "the midpoint is a third shape", "a fast reverse continues"],
  },
  {
    name: "own-after-dispose",
    why: "work registered on a disposed scope would never be released",
    file: "src/engine/resources.js",
    from: "        if (disposed) release();",
    to: "        if (disposed) { /* mutation: leaked */ }",
    expect: ["work registered while a scope is disposing", "stopping the core disposes every scope"],
  },
  {
    name: "policy-fallback-drift",
    why: "the fallback used before the stylesheet arrives would stop matching the token",
    file: "src/features/policy.js",
    from: '"dialog-exit", 295',
    to: '"dialog-exit", 200',
    expect: ["the policy falls back to the token values"],
  },
  {
    name: "rewrite-retire",
    why: "a rewritten or shortened run would keep its old highlight and never settle",
    file: "src/engine/createStreamIndex.js",
    from: "        item.stale = true;",
    to: "        /* mutation: stale run kept */",
    expect: ["a same-length rewrite retires the ranges"],
  },
];

const filter = process.argv[2];
const selected = filter ? MUTATIONS.filter((m) => m.name.includes(filter)) : MUTATIONS;
if (!selected.length) {
  console.error(`no mutation matches "${filter}"`);
  process.exit(2);
}

const sha = (text) => createHash("sha256").update(text).digest("hex");

// Every file this process has written, so a signal or a crash can still put the
// tree back exactly as it was.
const dirty = new Map();
const restoreAll = () => {
  for (const [path, original] of dirty) {
    try {
      writeFileSync(path, original);
    } catch {
      /* nothing better to do while exiting */
    }
  }
  dirty.clear();
};
process.on("exit", restoreAll);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    restoreAll();
    console.error(`\ninterrupted by ${signal}; every mutated file was restored`);
    process.exit(130);
  });
}
process.on("uncaughtException", (error) => {
  restoreAll();
  console.error("unexpected error; every mutated file was restored");
  console.error(error);
  process.exit(1);
});

const parseFailures = (stdout) => [...stdout.matchAll(/^not ok \d+ - (.+)$/gm)].map((m) => m[1].trim());

const runLayer = () => {
  const run = spawnSync(process.execPath, LAYER, {
    cwd: root,
    encoding: "utf8",
    timeout: 180000,
  });
  if (run.error) return { crashed: true, reason: String(run.error.message ?? run.error), failures: [] };
  if (run.signal) return { crashed: true, reason: `killed by ${run.signal}`, failures: [] };
  const failures = parseFailures(run.stdout ?? "");
  if (run.status !== 0 && !failures.length) {
    const tail = (run.stderr ?? "").split("\n").slice(0, 3).join(" ");
    return { crashed: true, reason: `exit ${run.status}: ${tail}`, failures };
  }
  return { crashed: false, failures };
};

// ---- 1. baseline -------------------------------------------------------------
const baseline = runLayer();
if (baseline.crashed) {
  console.error(`baseline could not run: ${baseline.reason}`);
  console.error("nothing was mutated and nothing was counted");
  process.exit(2);
}
if (baseline.failures.length) {
  console.error(`baseline is not green: ${baseline.failures.length} failing before any mutation`);
  for (const name of baseline.failures.slice(0, 8)) console.error(`  - ${name}`);
  console.error("nothing was mutated and nothing was counted");
  process.exit(2);
}
console.log(`baseline green (${LAYER_LABEL})\n`);

// ---- 2. mutate ---------------------------------------------------------------
const results = [];
for (const mutation of selected) {
  const targetPath = path.join(root, mutation.file);
  const original = readFileSync(targetPath, "utf8");
  const before = sha(original);

  if (!original.includes(mutation.from)) {
    results.push({ name: mutation.name, status: "skipped", reason: "pattern not found in the source" });
    console.log(`skipped  ${mutation.name.padEnd(22)} pattern not found`);
    continue;
  }

  const mutated = original.replace(mutation.from, mutation.to);
  dirty.set(targetPath, original);
  writeFileSync(targetPath, mutated);

  // The mutation has to be in the file, not merely attempted.
  const readBack = readFileSync(targetPath, "utf8");
  if (!readBack.includes(mutation.to) || readBack === original) {
    writeFileSync(targetPath, original);
    dirty.delete(targetPath);
    results.push({ name: mutation.name, status: "skipped", reason: "the write did not apply" });
    console.log(`skipped  ${mutation.name.padEnd(22)} the write did not apply`);
    continue;
  }

  let run;
  try {
    run = runLayer();
  } finally {
    writeFileSync(targetPath, original);
    dirty.delete(targetPath);
  }

  // The restore is verified, not assumed.
  if (sha(readFileSync(targetPath, "utf8")) !== before) {
    console.error(`FATAL: ${mutation.file} was not restored byte for byte`);
    process.exit(1);
  }

  if (run.crashed) {
    results.push({ name: mutation.name, status: "error", reason: run.reason });
    console.log(`error    ${mutation.name.padEnd(22)} ${run.reason}`);
    continue;
  }

  const failures = run.failures.filter((name) => !baseline.failures.includes(name));
  const expected = failures.filter((name) => mutation.expect.some((fragment) => name.includes(fragment)));
  if (expected.length) {
    results.push({
      name: mutation.name,
      why: mutation.why,
      file: mutation.file,
      status: "caught",
      failing: expected.slice(0, 6),
      failingCount: failures.length,
    });
    console.log(`caught   ${mutation.name.padEnd(22)} ${expected[0]}`);
    continue;
  }

  results.push({
    name: mutation.name,
    why: mutation.why,
    file: mutation.file,
    status: failures.length ? "unexpected" : "missed",
    failing: failures.slice(0, 6),
    failingCount: failures.length,
  });
  console.log(
    failures.length
      ? `unexpected ${mutation.name.padEnd(21)} only unrelated tests failed: ${failures.slice(0, 2).join(" | ")}`
      : `MISSED   ${mutation.name.padEnd(22)} nothing failed`,
  );
}

// ---- 3. report ---------------------------------------------------------------
const applied = results.filter((r) => r.status !== "skipped");
const caught = applied.filter((r) => r.status === "caught");
const missed = applied.filter((r) => r.status === "missed" || r.status === "unexpected");
const skipped = results.filter((r) => r.status === "skipped");
const errored = applied.filter((r) => r.status === "error");

writeFileSync(
  path.join(root, "mutation-check.json"),
  JSON.stringify({ baseline: "green", layer: LAYER_LABEL, results }, null, 2),
);

console.log(
  `\n${caught.length}/${applied.length} applied mutations caught` +
    (skipped.length ? `, ${skipped.length} skipped (not applied, not counted)` : "") +
    (errored.length ? `, ${errored.length} environment errors` : ""),
);
if (missed.length || errored.length) process.exitCode = 1;
