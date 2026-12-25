import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Trees that are source. `dist/` and `evidence/` are deliberately absent: the first
// is build output, the second is generated evidence. `lib/` is split rather than
// absent: `lib/client.js` is the bundle the build writes, while `lib/server/` and
// `lib/session-delete.js` are hand-written code the build and the tests import, so
// editing them has to move the identity exactly like editing anything under src/.
export const SOURCE_TREES = [
  "src",
  "test",
  "tools",
  "docs",
  "fonts",
  "lib/server",
];
// The manifest and lockfile are build *inputs*: a dependency bump has to move the
// identity even though no file under src/ changed.
export const SOURCE_FILES = [
  ".gitattributes",
  ".editorconfig",
  ".gitignore",
  ".github/workflows/test.yml",
  "CHANGELOG.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "README.md",
  "README.en.md",
  "LICENSE",
  "NOTICE.md",
  "icon.svg",
  "index.js",
  "cordis.patch.yml",
  "audit.mjs",
  "package.json",
  "package-lock.json",
  "lib/session-delete.js",
];
// Anything produced by a build, found by path fragment rather than by a fixed list
// of directories so a new output folder cannot silently join the identity.
export const BUILD_OUTPUT_FRAGMENTS = [
  "/generated/",
  "/node_modules/",
  "/dist/",
];

export function isBuildOutput(relativePath) {
  const normal = `/${relativePath.split(path.sep).join("/")}`;
  return BUILD_OUTPUT_FRAGMENTS.some((fragment) => normal.includes(fragment));
}

function walk(dir, out = []) {
  for (const entry of fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) throw Error("Unexpected source link: " + full);
    if (entry.isDirectory()) {
      if (!BUILD_OUTPUT_FRAGMENTS.includes("/" + entry.name + "/"))
        walk(full, out);
    } else out.push(full);
  }
  return out;
}

export function sourceFileList(root = process.cwd()) {
  const files = [];
  for (const tree of SOURCE_TREES) {
    const full = path.resolve(root, tree);
    if (!fs.lstatSync(full).isDirectory())
      throw Error("Expected source directory: " + full);
    files.push(...walk(full));
  }
  for (const file of SOURCE_FILES) {
    const full = path.resolve(root, file);
    if (!fs.lstatSync(full).isFile())
      throw Error("Expected source file: " + full);
    files.push(full);
  }
  return files.filter((file) => !isBuildOutput(path.relative(root, file)));
}

export function hashSourceFiles(files, root = process.cwd()) {
  const hash = crypto.createHash("sha256");
  const paths = files
    .map((file) => path.relative(root, file).split(path.sep).join("/"))
    .sort();
  for (const relative of paths) {
    const file = path.resolve(root, relative);
    hash.update(relative);
    hash.update("\0");
    hash.update(fs.readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex");
}

export function hashSource(root = process.cwd()) {
  const files = sourceFileList(root);
  return { files, sha256: hashSourceFiles(files, root) };
}
