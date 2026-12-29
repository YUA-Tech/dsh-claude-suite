import { existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../..", import.meta.url);
const rootDir = fileURLToPath(root);
const read = (file) => fs.readFileSync(new URL(file, root), "utf8");
const pkg = JSON.parse(read("package.json"));

test("package.json is the single source of the version", () => {
  assert.match(pkg.version, /^\d+\.\d+\.\d+(?:-rc\.\d+)?$/);
  const versionsInLog = [...read("CHANGELOG.md").matchAll(/^## (\d+\.\d+\.\d+(?:-rc\.\d+)?)\b/gm)].map(m => m[1]);
  assert.equal(versionsInLog[0], pkg.version);
  assert.equal(new Set(versionsInLog).size, versionsInLog.length, "duplicate release heading");
  assert.ok(read("README.en.md").includes(pkg.engines.dsh));
  assert.equal(pkg.license, "MIT");
  assert.equal(pkg.engines.node, ">=20");
  assert.ok(pkg.engines.dsh, "a DSH range is declared");
  const versions = pkg.engines.dsh.split(" || ");
  assert.equal(new Set(versions).size,versions.length);
  for (const v of versions) assert.match(v,/^\d+\.\d+\.\d+(?:-rc\.\d+)?$/);
  assert.deepEqual(JSON.parse(read("package-lock.json")).packages[""].engines,pkg.engines);
  // The lockfile root is the manifest npm ci compares against; a drifted range
  // here silently disagrees with the exact versions package.json requires.
  const lockRoot = JSON.parse(read("package-lock.json")).packages[""];
  assert.deepEqual(lockRoot.dependencies, pkg.dependencies);
  assert.deepEqual(lockRoot.devDependencies, pkg.devDependencies);
  assert.equal(JSON.parse(read("BUILD.json")).dsh,pkg.engines.dsh);
  assert.ok(read("README.md").includes(pkg.engines.dsh));
  assert.ok(read(".github/workflows/test.yml").includes("fromJSON(needs.gate.outputs.versions)"));
});

test("lockfile, client and build ID follow the package version", () => {
  const readme = read("README.md");
  assert.equal(
    JSON.parse(read("package-lock.json")).packages[""].version,
    pkg.version,
  );
  assert.ok(read("lib/client.js").includes(JSON.stringify(pkg.version)));
  assert.match(readme, /BUILD\.json/, "identity is read from the build record");
  const build = JSON.parse(read("BUILD.json"));
  assert.ok(
    build.buildId.startsWith(pkg.version + "+"),
    "build id is version + source hash",
  );
  // A Node version in the manifest would make the tarball depend on the machine
  // that packed it. RELEASE.txt, outside the package, carries that number.
  assert.equal(
    Object.hasOwn(build, "node"),
    false,
    "BUILD.json must stay independent of the packaging Node version",
  );
});

test("both READMEs point to this version's GitHub release and installable files", () => {
  const releases = "https://github.com/YUA-Tech/dsh-claude-suite/releases";
  const tag = "install-" + pkg.version;
  const download = releases + "/download/" + tag + "/";
  const installer = pkg.name + "-" + pkg.version + ".tgz";
  const source = pkg.name + "-src-" + pkg.version + ".tar.gz";
  for (const file of ["README.md", "README.en.md"]) {
    const page = read(file);
    assert.ok(page.includes("(" + releases + "/tag/" + tag + ")"), file);
    for (const name of [installer, source, "RELEASE.txt"])
      assert.ok(page.includes("(" + download + name + ")"), file + ": " + name);
    assert.ok(page.includes("npm install " + download + installer), file);
    assert.ok(page.includes("npm install ./" + installer), file);
    assert.ok(page.includes("BUILD.json"), file);
  }
});

test("both READMEs link to packaged documents and versioned screenshots", () => {
  const raw = "https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-" + pkg.version + "/";
  const screenshots = fs.readdirSync(new URL("docs/screenshots/", root)).filter(name => name.endsWith(".png"));
  for (const required of ["01-home", "02-sidebar", "03-heatmap", "04-motion-studio", "zh", "en", "view-options-dark", "view-options-light"])
    assert.ok(screenshots.includes(required + ".png"), required);
  for (const file of ["README.md", "README.en.md"]) {
    const page = read(file);
    assert.ok(pkg.files.includes(file));
    assert.ok(page.includes(raw + "icon.svg"), file);
    for (const name of screenshots)
      assert.ok(page.includes("(" + raw + "docs/screenshots/" + name + ")"), file + ": " + name);
    for (const [, link] of page.matchAll(/(?:\]\(|(?:href|src)=")([^")]+)[")]/g)) {
      if (link.startsWith(raw)) {
        const target = new URL(link.slice(raw.length), root);
        assert.ok(target.href.startsWith(root.href) && fs.statSync(target).isFile(), link);
        continue;
      }
      if (/^https?:/.test(link)) continue;
      const target = new URL(link, root);
      assert.ok(target.href.startsWith(root.href), link);
      assert.ok(fs.statSync(target).isFile(), link);
      assert.ok(link === "package.json" || pkg.files.some(entry =>
        entry === link || (entry.endsWith("/") && link.startsWith(entry))), link);
    }
  }
});

test("every file in the package whitelist exists", () => {
  for (const entry of pkg.files) {
    const clean = entry.replace(/\/$/, "");
    assert.ok(fs.existsSync(new URL(clean, root)), `${entry} exists`);
  }
  assert.ok(pkg.files.includes("lib/client.js"));
  assert.ok(pkg.files.includes("LICENSE"));
  assert.ok(pkg.files.includes("BUILD.json"));
});

test("BUILD.json, when present, matches the package", () => {
  if (!fs.existsSync(new URL("BUILD.json", root))) return;
  const build = JSON.parse(read("BUILD.json"));
  assert.equal(build.version, pkg.version);
  assert.equal(build.name, pkg.name);
  assert.equal(build.sourceSha256.length, 64);
  const client = fs.readFileSync(new URL("lib/client.js", root));
  assert.equal(build.clientBytes, client.length);
  assert.equal(
    build.clientSha256,
    createHash("sha256").update(client).digest("hex"),
    "BUILD.json records a different client hash than the built file",
  );
  assert.ok(
    build.buildId.startsWith(pkg.version),
    "build id carries the version",
  );
});
test("the source identity excludes build output and covers real source", async () => {
  const { sourceFileList, isBuildOutput, hashSource, hashSourceFiles } =
    await import("../../tools/build/hashSource.mjs");
  const files = sourceFileList(rootDir).map((f) =>
    path.relative(rootDir, f).split(path.sep).join("/"),
  );
  assert.equal(
    files.some((f) => f.includes("/generated/")),
    false,
    "test/generated is build output, not source",
  );
  assert.equal(isBuildOutput("test/generated/client.js"), true);
  assert.equal(isBuildOutput("src/main.js"), false);
  assert.equal(isBuildOutput("docs/BUILD.md"), false);
  assert.ok(
    files.includes("src/engine/streamFade.js"),
    "engine source is in the identity",
  );
  assert.ok(
    files.includes("package.json"),
    "the manifest is a build input, so it belongs to the identity",
  );
  assert.ok(files.includes("package-lock.json"), "and so does the lockfile");
  // The server side is hand-written source even though it lives next to the bundle.
  assert.ok(
    files.includes("lib/server/fonts.js"),
    "hand-written server code is in the identity",
  );
  assert.ok(
    files.includes("lib/session-delete.js"),
    "and so is the session-delete entry",
  );
  assert.equal(
    files.includes("lib/client.js"),
    false,
    "the bundle is output, not source",
  );

  // The identity must be a function of source alone: writing a build output must
  // not move it, while editing a real source file must.
  const before = hashSource(rootDir).sha256;
  assert.equal(JSON.parse(read("BUILD.json")).sourceSha256, before);
  for (const file of [
    "README.md",
    "README.en.md",
    "docs/screenshots/zh.png",
    "docs/screenshots/en.png",
    "NOTICE.md",
    "icon.svg",
    "LICENSE",
    "fonts/NOTICE.md",
  ])
    assert.ok(files.includes(file));
  const scratch = [];
  for (const probe of ["test/generated/__probe.js", "dist/__probe.js"]) {
    const full = path.join(rootDir, probe);
    if (!existsSync(full)) {
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, "probe");
      scratch.push(full);
    }
  }
  try {
    assert.equal(
      hashSource(rootDir).sha256,
      before,
      "build output does not move the identity",
    );
  } finally {
    for (const file of scratch) rmSync(file, { force: true });
  }
  assert.equal(
    hashSource(rootDir).sha256,
    before,
    "cleaning the probe restores the identity",
  );

  const real = files.find((f) => f === "src/engine/tween.js");
  assert.ok(real, "the tween module is part of the identity");
  assert.notEqual(
    hashSourceFiles([path.join(rootDir, real)], rootDir),
    hashSourceFiles([path.join(rootDir, "src/engine/iconMorph.js")], rootDir),
    "different files hash differently",
  );
});
