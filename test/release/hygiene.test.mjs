import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { readdir } from "node:fs/promises";

const root = new URL("../../", import.meta.url);
const read = (rel) => readFile(new URL(rel, root), "utf8");

async function files(dir, ext) {
  return (await readdir(new URL(dir + "/", root), {recursive:true}))
    .filter(file=>file.endsWith(ext)).map(file=>dir+"/"+file.replaceAll("\\","/"));
}

test("source carries no debug leftovers", async () => {
  const offenders = [];
  for (const file of await files("src",".js")) {
    const text = await read(file);
    if (/\bdebugger\b/.test(text)) offenders.push(`${file}: debugger`);
    for (const m of text.matchAll(/console\.(log|debug|info)\s*\(/g)) {
      offenders.push(`${file}: console.${m[1]}`);
    }
    for (const m of text.matchAll(/\b(TODO|FIXME|XXX|HACK)\b/g)) {
      offenders.push(`${file}: ${m[1]}`);
    }
  }
  assert.deepEqual(offenders, [], "debug leftovers must not ship");
});

test("reference pages and governance documents are packaged", async () => {
  const docs = [];
  for (const file of await files("docs",".md"))
    docs.push(file.replaceAll("\\", "/"));
  assert.deepEqual(docs.sort(), [
    "docs/BUILD.md",
    "docs/FONTS.md",
    "docs/MAINTENANCE.md",
    "docs/RUNTIME.md",
    "docs/TESTS.md",
    "docs/TEXT-MOTION.md",
  ]);
  const pkg = JSON.parse(await read("package.json"));
  for (const file of ["CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md"]) {
    assert.ok(pkg.files.includes(file));
    assert.ok((await read(file)).trim().length > 0);
  }
  for (const file of ["HISTORY.md", "RESEARCH.md"]) {
    assert.ok(!pkg.files.includes(file));
    await assert.rejects(stat(new URL(file, root)), { code: "ENOENT" });
  }
});

test("every command the docs tell you to run exists", async () => {
  const pkg = JSON.parse(await read("package.json"));
  const scripts = new Set(Object.keys(pkg.scripts || {}));
  const docs = [
    "README.md", "README.en.md",
    "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md",
    "docs/BUILD.md",
    "docs/TESTS.md",
    "docs/FONTS.md",
    "docs/MAINTENANCE.md",
    "docs/RUNTIME.md",
  ];
  const missing = [];
  for (const doc of docs) {
    const text = await read(doc);
    for (const m of text.matchAll(/npm run ([a-z:]+)/g)) {
      if (!scripts.has(m[1])) missing.push(`${doc}: npm run ${m[1]}`);
    }
    for (const m of text.matchAll(
      /node (tools\/[\w./-]+\.mjs|audit\.mjs|test\/[\w.-]+\.mjs)/g,
    )) {
      try {
        await stat(new URL(m[1], root));
      } catch {
        missing.push(`${doc}: node ${m[1]}`);
      }
    }
  }
  assert.deepEqual(missing, [], "documented but not runnable");
});

test("all local reference links resolve inside the source tree", async () => {
  for (const file of [
    "README.md", "README.en.md",
    "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md",
    "NOTICE.md",
    "fonts/NOTICE.md",
    "docs/BUILD.md",
    "docs/RUNTIME.md",
    "docs/TESTS.md",
    "docs/FONTS.md",
    "docs/MAINTENANCE.md",
    "docs/TEXT-MOTION.md",
  ]) {
    const content = await read(file);
    for (const [, href] of content.matchAll(/\]\(([^)]+)\)/g)) {
      if (/^https?:/.test(href)) continue;
      const url = new URL(href, new URL(file, root));
      assert.ok(url.href.startsWith(root.href));
      assert.ok((await stat(url)).isFile(), href);
    }
  }
});

test("hand-written text sources use LF line endings only", async () => {
  // .gitattributes and .editorconfig pin eol=lf. A stray CR means a file was
  // edited with CRLF tooling and would change the source hash across platforms.
  const textual = /\.(?:m?js|css|md|svg|html|ya?ml|json|txt)$/;
  const exempt = /^test\/data\/|\/OFL\.txt$/;
  const listed = [
    "index.js", "audit.mjs", "package.json", "README.md", "README.en.md", "NOTICE.md", "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md",
    "cordis.patch.yml", "icon.svg", "lib/session-delete.js",
    ".gitattributes", ".editorconfig", ".gitignore", ".github/workflows/test.yml",
  ];
  for (const dir of ["src", "lib/server", "test", "tools", "docs", "fonts"])
    for (const name of await readdir(new URL(dir + "/", root), { recursive: true }))
      listed.push(dir + "/" + name.replaceAll("\\", "/"));
  const offenders = [];
  for (const file of listed) {
    if (exempt.test(file) || (!textual.test(file) && file.includes("/"))) continue;
    let info;
    try {
      info = await stat(new URL(file, root));
    } catch (error) {
      // release.test temporarily writes generated/__probe.js; a broad directory
      // listing can see it just before that parallel test removes it again.
      if (error.code === "ENOENT") continue;
      throw error;
    }
    if (info.isDirectory()) continue;
    try {
      if ((await read(file)).includes("\r")) offenders.push(file);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  assert.deepEqual(offenders, [], "CR found in LF-only sources");
});

test("every file a package script runs exists", async () => {
  const pkg = JSON.parse(await read("package.json"));
  const missing = [];
  for (const [name, command] of Object.entries(pkg.scripts)) {
    for (const m of command.matchAll(/node (?:--[\w-]+ )*((?:tools|test)\/[\w./-]+\.mjs|audit\.mjs)/g)) {
      try {
        await stat(new URL(m[1], root));
      } catch {
        missing.push(`${name}: ${m[1]}`);
      }
    }
  }
  assert.deepEqual(missing, [], "scripts point at files that do not exist");
});

test("tools are grouped by purpose and nothing sits loose in tools/", async () => {
  const entries = await readdir(new URL("tools/", root), { withFileTypes: true });
  assert.deepEqual(entries.filter((entry) => !entry.isDirectory()).map((entry) => entry.name), []);
  assert.deepEqual(entries.map((entry) => entry.name).sort(), ["assets", "bench", "build", "ci"]);
});
