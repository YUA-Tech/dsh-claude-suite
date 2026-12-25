import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, relative, resolve, sep } from "node:path";
import { hashSource } from "./hashSource.mjs";

const build = JSON.parse(readFileSync("BUILD.json", "utf8"));
const { files, sha256 } = hashSource();
if (build.sourceSha256 !== sha256)
  throw Error("Run the build and release checks before exporting source");
const stage = mkdtempSync(join(tmpdir(), "dsh-src-"));
const folder = "dsh-claude-suite";
const archive = resolve("dist", folder + "-src-" + build.version + ".tar.gz");
try {
  const expected = [];
  for (const file of files) {
    const name = relative(process.cwd(), file).split(sep).join("/");
    if (
      !/^[\w./-]+$/.test(name) ||
      name.includes("..") ||
      /(^|\/)(node_modules|evidence|dist|generated|__pycache__|\.git)(\/|$)/.test(
        name,
      ) ||
      !/^(?:LICENSE|\.gitignore|\.gitattributes|\.editorconfig|.+\.(?:m?js|css|md|svg|png|html|yml|json|txt))$/.test(
        name,
      )
    )
      throw Error("Unexpected source file " + name);
    const dst = join(stage, folder, name);
    mkdirSync(dirname(dst), { recursive: true });
    copyFileSync(file, dst);
    expected.push(folder + "/" + name);
  }
  if (hashSource(join(stage, folder)).sha256 !== sha256)
    throw Error("Staged sources differ");
  mkdirSync("dist", { recursive: true });
  execFileSync("tar", ["-czf", archive, "-C", stage, folder]);
  const actual = execFileSync("tar", ["-tzf", archive], { encoding: "utf8" })
    .split(/\r?\n/)
    .filter((p) => p && !p.endsWith("/"));
  if (JSON.stringify(expected.sort()) !== JSON.stringify(actual.sort()))
    throw Error("Unexpected source archive inventory");
  console.log("Verified", actual.length, "source files", sha256);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
