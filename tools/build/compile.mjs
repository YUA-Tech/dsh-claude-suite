import { indexSelectors } from "./indexSelectors.mjs";
import {poolLiterals} from "./literals.mjs";
import {privateBindings} from "./privateBindings.mjs";
import { writeBuildManifest } from "./buildManifest.mjs";
import { expandRanges } from "../../src/engine/fontRanges.js";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import {
  NOTO_SERIF_SC_FILES,
  NOTO_SERIF_SC_VERSION,
} from "../../lib/server/font-catalog.js";
import { chunkRouteFor, STABLE_CHUNK_ROUTE, CHUNK_FILE } from "../../lib/server/client-chunk.js";
import { build, transform } from "esbuild";
import { minify } from "terser";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { hashSource } from "./hashSource.mjs";
import {cssWords, cssChars, makeLookup, expandCss, encodeCss} from "./cssCodec.mjs";

// Reuse the artefact when nothing that feeds it moved. The identity is the source
// hash *and* the bytes of every build output it produced, so a stale, corrupt, or
// hand-edited bundle, test bundle, or module inventory can never be mistaken for
// a fresh one. `node tools/build/compile.mjs --force` rebuilds regardless.
const sha256Of = (buf) => createHash("sha256").update(buf).digest("hex");
const INTEGRITY_PATH = "test/generated/build-integrity.json";

const alreadyBuilt = () => {
  if (process.argv.includes("--force")) return false;
  try {
    const integrity = JSON.parse(readFileSync(INTEGRITY_PATH, "utf8"));
    const { sha256 } = hashSource(process.cwd());
    if (sha256 !== integrity.sourceSha256) return false;
    const client = readFileSync("lib/client.js");
    const clientSha = sha256Of(client);
    if (clientSha !== integrity.clientSha256) return false;
    if (client.includes("window.modules")) return false;
    if (existsSync("BUILD.json")) {
      const build = JSON.parse(readFileSync("BUILD.json", "utf8"));
      if (build.sourceSha256 === sha256 && build.clientSha256 !== clientSha)
        return false;
    }
    const testClient = readFileSync("test/generated/client.js");
    if (
      !testClient.length ||
      sha256Of(testClient) !== integrity.testClientSha256
    )
      return false;
    const modulesRaw = readFileSync("test/generated/modules.json");
    if (!modulesRaw.length || sha256Of(modulesRaw) !== integrity.modulesSha256)
      return false;
    const meta = JSON.parse(modulesRaw.toString("utf8"));
    if (!meta || typeof meta.inputs !== "object" || meta.inputs === null)
      return false;
    const lazy = readFileSync("lib/client.lazy.js");
    if (!lazy.length || sha256Of(lazy) !== integrity.lazySha256) return false;
    if (lazy.includes("window.modules")) return false;
    const lazyModulesRaw = readFileSync("test/generated/modules-lazy.json");
    if (
      !lazyModulesRaw.length ||
      sha256Of(lazyModulesRaw) !== integrity.lazyModulesSha256
    )
      return false;
    if (existsSync("BUILD.json")) {
      const build = JSON.parse(readFileSync("BUILD.json", "utf8"));
      if (build.sourceSha256 === sha256 && build.clientLazySha256 !== sha256Of(lazy))
        return false;
    }
    console.log(
      `build up to date (source ${sha256.slice(0, 12)}), nothing to rebuild`,
    );
    return true;
  } catch {
    return false;
  }
};
if (alreadyBuilt()) {
  if (!existsSync("BUILD.json")) writeBuildManifest();
  process.exit(0);
}

const require = createRequire(import.meta.url);
const notoPkgPath = require.resolve(
  "@fontsource-variable/noto-serif-sc/package.json",
);
const notoPkg = JSON.parse(readFileSync(notoPkgPath, "utf8"));
if (notoPkg.version !== NOTO_SERIF_SC_VERSION) {
  throw Error(
    `Expected @fontsource-variable/noto-serif-sc@${NOTO_SERIF_SC_VERSION}, got ${notoPkg.version}`,
  );
}
const ranges = JSON.parse(
  readFileSync(join(dirname(notoPkgPath), "unicode.json"), "utf8"),
);
const rangeKeys = Object.keys(ranges);
if (rangeKeys.length !== NOTO_SERIF_SC_FILES.length) {
  throw Error(
    `Subset count mismatch: unicode.json has ${rangeKeys.length}, catalog has ${NOTO_SERIF_SC_FILES.length}`,
  );
}
// Named or noncanonical ranges stay verbatim. Verify every compact shard
// against Fontsource during the build, including order and punctuation.
function packRanges(raw) {
  if (!/^U\+[0-9a-f]+(?:-[0-9a-f]+)?(?:,U\+[0-9a-f]+(?:-[0-9a-f]+)?)*$/.test(raw)) return raw;
  let next = 0, data = "";
  function write(value) {
    while (value >= 32) {
      data += String.fromCharCode(72 + (value & 31));
      value >>>= 5;
    }
    data += String.fromCharCode(40 + value);
  }
  for (const range of raw.split(",")) {
    const [start, end = start] = range.slice(2).split("-").map(x => parseInt(x,16));
    if (start < next || end < start || end > 0x10ffff) return raw;
    write((start - next) * 2 + Number(start !== end));
    if (end !== start) write(end - start);
    next = end + 1;
  }
  if (expandRanges(data) !== raw) throw Error("Font range round trip failed");
  return data;
}
// Store the common route once, keeping the server catalog authoritative.
const prefix = `/claude-suite-font/noto-serif-sc-${NOTO_SERIF_SC_VERSION}-`;
const suffix = "-wght-normal.woff2";
const subsets = NOTO_SERIF_SC_FILES.map(({ id, route }) => {
  const subset = id.slice("noto-serif-sc-".length);
  const key = /^\d+$/.test(subset) ? `[${subset}]` : subset;
  const range = ranges[key];
  if (!range) throw Error("Missing Unicode range for " + id);
  if (prefix + subset + suffix !== route) throw Error("Font route mismatch: " + route);
  return [subset, packRanges(range)];
});
const han = {prefix, suffix, subsets};
// Both entry builds use the same CSS. Share in-flight transforms by absolute path.
const cssJobs = new Map();
const assets = {
  name: "font-catalog",
  setup(api) {
    privateBindings(api);
    api.onResolve({filter: /^suite:css-words$/}, () => ({path:"words", namespace:"css-words"}));
    api.onLoad({filter: /.*/, namespace:"css-words"}, () => ({
      loader: "js",
      contents: `const lookup = (${makeLookup.toString()})(${JSON.stringify(cssWords)},${JSON.stringify(cssChars)}); export default ${expandCss.toString()}`,
    }));
    api.onLoad({ filter: /\.css$/ }, async ({ path }) => {
      if (!cssJobs.has(path))
        cssJobs.set(
          path,
          transform(readFileSync(path, "utf8"), {
            loader: "css",
            // Expand nested state rules on switches so the rightmost
            // selector remains keyed by an actual element on every path.
            supported: basename(path) === "switches.css" ? { nesting: false } : {},
            minifyWhitespace: true,
            minifySyntax: true,
            legalComments: "inline",
            charset: "utf8",
          }),
        );
      const result = await cssJobs.get(path);
      return {
        loader: "js",
        contents: `import expand from "suite:css-words"; export default expand(${JSON.stringify(encodeCss(indexSelectors(result.code)))})`,
        warnings: result.warnings,
      };
    });
    api.onResolve({ filter: /^suite:han-ranges$/ }, () => ({
      path: "ranges",
      namespace: "suite",
    }));
    api.onResolve({ filter: /^suite:lazy-chunk$/ }, () => ({
      path: "lazy-chunk",
      namespace: "suite",
    }));
    api.onLoad({ filter: /.*/, namespace: "suite" }, ({ path }) => ({
      loader: "json",
      contents: JSON.stringify(path === "lazy-chunk" ? lazyChunk : han),
    }));
  },
};
mkdirSync("test/generated", { recursive: true });
const integrity = {
  sourceSha256: hashSource(process.cwd()).sha256,
  clientSha256: "",
  testClientSha256: "",
  modulesSha256: "",
  lazySha256: "",
  lazyModulesSha256: "",
};
// The deferred chunk is built first: its content hash names the route the entry
// bundle has to ask for, and the server derives the same route from the same
// bytes, so the two can never disagree about which chunk is current.
let lazyChunk = { route: "", stableRoute: "", file: "" };
// Keep esbuild's per-module attribution for regression checks. Compress and rename
// local identifiers in the linked script. Host properties and the lazy API
// must keep their original spellings across independent builds.
async function finalizeScript(result) {
  const {code} = await minify(result.outputFiles[0].text, {
    ecma: 2022, compress: {passes: 3}, mangle: true, format: {comments: /GreenSock/},
  });
  if (!code) throw Error("Empty linked client");
  const packed = poolLiterals(code);
  new vm.Script(packed);
  return {text: packed, contents: Buffer.from(packed)};
}
async function compileChunk() {
  const result = await build({
    plugins: [assets],
    logLevel: "silent",
    entryPoints: ["src/lazy.js"],
    mangleProps: /_private$/,
    bundle: true,
    platform: "browser",
    format: "iife",
    target: "chrome110",
    write: false,
    treeShaking: true,
    minify: true,
    charset: "utf8",
    legalComments: "eof",
    loader: { ".css": "text" },
    define: { __TEST__: "false", __SUITE_BUILD__: JSON.stringify(integrity.sourceSha256) },
    metafile: true,
  });
  if (result.warnings.length) throw Error(JSON.stringify(result.warnings));
  const bytes = await finalizeScript(result);
  if (bytes.text.includes("window.modules"))
    throw Error("Test exports in deferred chunk");
  return { bytes, result };
}
async function compile(fixture) {
  const result = await build({
    plugins: [assets],
    logLevel: "silent",
    entryPoints: ["src/main.js"],
    mangleProps: /_private$/,
    bundle: true,
    platform: "browser",
    format: "iife",
    target: "chrome110",
    write: false,
    treeShaking: true,
    minify: true,
    charset: "utf8",
    legalComments: "none",
    loader: { ".css": "text" },
    define: { __TEST__: String(fixture) },
    metafile: true,
  });
  if (result.warnings.length) throw Error(JSON.stringify(result.warnings));
  const bytes = await finalizeScript(result);
  if (!fixture && bytes.text.includes("window.modules"))
    throw Error("Test exports in production client");
  return { fixture, bytes, result };
}
const chunk = await compileChunk();
const chunkSha = sha256Of(chunk.bytes.contents);
lazyChunk = Object.freeze({
  build: integrity.sourceSha256,
  route: chunkRouteFor(chunkSha),
  stableRoute: STABLE_CHUNK_ROUTE,
  file: CHUNK_FILE,
});
const builds = await Promise.all([compile(false), compile(true)]);
if (hashSource().sha256 !== integrity.sourceSha256)
  throw Error("Build inputs changed during compilation");
writeFileSync("lib/client.lazy.js", chunk.bytes.contents);
integrity.lazySha256 = chunkSha;
const lazyModulesJson = JSON.stringify(chunk.result.metafile, null, 2);
writeFileSync("test/generated/modules-lazy.json", lazyModulesJson);
integrity.lazyModulesSha256 = sha256Of(Buffer.from(lazyModulesJson, "utf8"));
for (const { fixture, bytes, result } of builds) {
  writeFileSync(
    fixture ? "test/generated/client.js" : "lib/client.js",
    bytes.contents,
  );
  if (fixture) {
    integrity.testClientSha256 = sha256Of(bytes.contents);
  } else {
    integrity.clientSha256 = sha256Of(bytes.contents);
    const modulesJson = JSON.stringify(result.metafile, null, 2);
    writeFileSync("test/generated/modules.json", modulesJson);
    integrity.modulesSha256 = sha256Of(Buffer.from(modulesJson, "utf8"));
  }
}
writeFileSync(INTEGRITY_PATH, JSON.stringify(integrity, null, 2) + "\n");

writeBuildManifest();
