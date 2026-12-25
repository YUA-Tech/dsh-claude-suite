import crypto from "node:crypto";
import fs from "node:fs";
import { hashSource } from "./hashSource.mjs";

export function writeBuildManifest() {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const integrity = JSON.parse(
    fs.readFileSync("test/generated/build-integrity.json", "utf8"),
  );
  const { files, sha256: sourceSha256 } = hashSource();

  const client = fs.readFileSync("lib/client.js");
  const clientLazy = fs.readFileSync("lib/client.lazy.js");
  const build = {
    name: pkg.name,
    version: pkg.version,
    buildId: `${pkg.version}+${sourceSha256.slice(0, 12)}`,
    sourceSha256,
    sourceFiles: files.length,
    clientBytes: client.length,
    clientSha256: crypto.createHash("sha256").update(client).digest("hex"),
    clientLazyBytes: clientLazy.length,
    clientLazySha256: crypto
      .createHash("sha256")
      .update(clientLazy)
      .digest("hex"),
    node: process.version,
    dsh: pkg.engines.dsh,
  };
  if (
    sourceSha256 !== integrity.sourceSha256 ||
    build.clientSha256 !== integrity.clientSha256 ||
    build.clientLazySha256 !== integrity.lazySha256
  )
    throw Error("Source or bundle changed before packaging");
  // `node` stays in the returned record and in RELEASE.txt, outside the tarball.
  // Recording it here would make two builds of the same source differ by the
  // Node version of the machine that packed them, which is noise for a file
  // whose whole job is to identify the build.
  const { node, ...manifest } = build;
  fs.writeFileSync("BUILD.json", JSON.stringify(manifest, null, 2) + "\n");

  return build;
}
