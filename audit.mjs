import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import vm from "node:vm";
import { transform } from "esbuild";

const read = (file) => fs.readFileSync(file, "utf8");
const files = [
  "index.js",
  ...["src", "lib"].flatMap((root) =>
    fs
      .readdirSync(root, { recursive: true })
      .map((name) => path.join(root, name).split(path.sep).join("/")),
  ),
]
  .filter((file) => /\.(js|css)$/.test(file))
  .sort();
const reports = [];
let js = 0,
  css = 0;
async function inspect(file) {
  const code = read(file);
  const loader = file.endsWith(".css") ? "css" : "js";
  if (loader === "js") {
    new vm.SourceTextModule(code, { identifier: file });
    js++;
  } else css++;
  const result = await transform(code, {
    loader,
    logLevel: "silent",
    target: "chrome110",
  });
  for (const issue of result.warnings)
    reports.push([file, issue.location?.line, issue.text]);
}
for (let start = 0; start < files.length; start += 8)
  await Promise.all(files.slice(start, start + 8).map(inspect));
for (const issue of reports.sort()) console.error(...issue);
console.log({ js, css, warnings: reports.length });
const pkg = JSON.parse(read("package.json"));
for (const file of [
  ...pkg.files,
  ...Object.values(pkg.exports),
  pkg.dsh.bundle.patch,
])
  assert.ok(fs.existsSync(file), file);
assert(!read("lib/client.js").includes("window.modules"));
assert(!read("lib/client.lazy.js").includes("window.modules"));
const meta = JSON.parse(read("test/generated/modules.json"));
const lazyMeta = JSON.parse(read("test/generated/modules-lazy.json"));
// The deferred chunk is a second bundle over the same source tree: a module is
// covered when either build consumes it, and nothing may be left out of both.
const inputs = { ...meta.inputs, ...lazyMeta.inputs };
const missing = files.filter(
  (file) => file.startsWith("src/") && !Object.hasOwn(inputs, file),
);
console.log("unbundled", missing);
assert.deepEqual(missing, []);
assert.equal(reports.length, 0);
