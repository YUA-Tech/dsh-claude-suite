import {writeBuildManifest} from "./buildManifest.mjs";
// Builds the release artifact: BUILD.json (version, build id, source hash,
// sizes), the npm tarball, and the SHA-256 of that tarball.
//
//   node tools/build/pack.mjs
//
// No timestamps are written on purpose: the same source tree must produce the
// same tarball bytes, and a clock reading would break that.

import crypto from "node:crypto";
import { hashSource } from "./hashSource.mjs";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));

execFileSync(process.execPath, ["tools/build/compile.mjs"], { stdio: "inherit" });
const build = writeBuildManifest();
const {sourceSha256} = build;
fs.mkdirSync("dist", { recursive: true });
const cli = process.env.npm_execpath;
const npmBin = cli ? process.execPath : "npm";
const packOutput = execFileSync(
  npmBin,
  [
    ...(cli ? [cli] : []),
    "pack",
    "--ignore-scripts",
    "--pack-destination",
    "dist",
    "--json",
  ],
  {
    encoding: "utf8",
    shell: !cli && process.platform === "win32",
  },
);
// npm 12 keys JSON by package name. Older npm versions return an array.
const report = JSON.parse(packOutput);
const packed = Array.isArray(report) ? report[0] : report[pkg.name];
if (packed?.name !== pkg.name || packed.version !== pkg.version) throw Error("Unexpected npm pack report");
const contents = new Set(packed.files.map(file => file.path));
for (const file of contents) {
  if (file.startsWith("docs/screenshots/")) throw Error("Repository screenshot in npm package: " + file);
}
for (const file of pkg.files.filter(name => !name.endsWith("/"))) {
  if (!contents.has(file)) throw Error("Missing npm file: " + file);
}
const filename = `${pkg.name}-${pkg.version}.tgz`;
if (packed.filename !== filename) throw Error("Unexpected npm pack output");
const tarball = path.join("dist", filename);
const bytes = fs.readFileSync(tarball);
// 1.2.0 includes RC2 integration, the expanded menu and its bilingual release notes.
const packageLimit = 416000;
if (bytes.length > packageLimit) throw Error("Package budget exceeded: " + bytes.length + " > " + packageLimit);
if (
  hashSource().sha256 !== sourceSha256 ||
  crypto
    .createHash("sha256")
    .update(fs.readFileSync("lib/client.js"))
    .digest("hex") !== build.clientSha256 ||
  crypto
    .createHash("sha256")
    .update(fs.readFileSync("lib/client.lazy.js"))
    .digest("hex") !== build.clientLazySha256
) {
  fs.unlinkSync(tarball);
  throw Error("Inputs changed while packing");
}
const tarSha256 = crypto.createHash("sha256").update(bytes).digest("hex");

const summary = {
  ...build,
  tarball,
  tarballBytes: bytes.length,
  tarballSha256: tarSha256,
};
// Written next to the artifact (not inside it) so the numbers can never disagree
// with the file they describe.
fs.writeFileSync(
  path.join("dist", "RELEASE.txt"),
  [
    `${build.name} ${build.version}`,
    `build id      ${build.buildId}`,
    `source sha256 ${build.sourceSha256} (${build.sourceFiles} files)`,
    `client        ${build.clientBytes} bytes, sha256 ${build.clientSha256}`,
    `deferred      ${build.clientLazyBytes} bytes, sha256 ${build.clientLazySha256}`,
    `node / dsh    ${build.node} / ${build.dsh}`,
    `tarball       ${tarball} (${bytes.length} bytes)`,
    `sha256        ${tarSha256}`,
    "",
  ].join("\n"),
);
console.log(JSON.stringify(summary, null, 2));
