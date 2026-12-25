import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));

test("the audit reports no warnings and nothing unbundled", () => {
  const run = spawnSync(
    process.execPath,
    ["--experimental-vm-modules", "audit.mjs"],
    {
      cwd: root,
      encoding: "utf8",
    },
  );
  assert.equal(run.status, 0, `audit failed:\n${run.stderr}`);
  assert.match(
    run.stdout,
    /warnings: 0\b/,
    `audit reported warnings:\n${run.stdout}`,
  );
  assert.match(
    run.stdout,
    /unbundled \[\]/,
    `audit reported unbundled modules:\n${run.stdout}`,
  );
  assert.match(
    run.stdout,
    /\{ js: \d+, css: \d+, warnings: 0 \}/,
    `audit did not print its inventory:\n${run.stdout}`,
  );
});

test("compile reuses valid outputs and rebuilds when a generated artifact is corrupted", () => {
  const ensure = spawnSync(process.execPath, ["tools/build/compile.mjs"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(ensure.status, 0, ensure.stderr);

  const reuse = spawnSync(process.execPath, ["tools/build/compile.mjs"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(reuse.status, 0, reuse.stderr);
  assert.match(
    reuse.stdout,
    /build up to date/,
    "unchanged source and artifacts reuse build",
  );

  const modulesPath = path.join(root, "test/generated/modules.json");
  const original = readFileSync(modulesPath, "utf8");
  writeFileSync(modulesPath, "{corrupt");
  try {
    const rebuild = spawnSync(process.execPath, ["tools/build/compile.mjs"], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(rebuild.status, 0, rebuild.stderr);
    assert.doesNotMatch(
      rebuild.stdout,
      /build up to date/,
      "corrupt modules.json forces rebuild",
    );
    const restored = JSON.parse(readFileSync(modulesPath, "utf8"));
    assert.equal(
      typeof restored.inputs,
      "object",
      "rebuild restores valid modules.json",
    );
  } finally {
    if (readFileSync(modulesPath, "utf8") === "{corrupt") {
      writeFileSync(modulesPath, original);
    }
  }
});
