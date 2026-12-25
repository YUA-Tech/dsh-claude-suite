// Release gate: missing dependencies must be failures, never skipped tests.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import {
  FONTS,
  NOTO_SERIF_SC_FILES,
  EB_GARAMOND_FILES,
  serveFont,
} from "../lib/server/fonts.js";
const expected = [...NOTO_SERIF_SC_FILES, ...EB_GARAMOND_FILES];
const byRoute = new Map(FONTS.map((font) => [font.route, font]));
assert.equal(
  byRoute.size,
  expected.length,
  "Font catalog must have unique routes",
);
const missing = expected.filter((d) => !byRoute.has(d.route));
assert.equal(
  missing.length,
  0,
  `Missing or invalid font assets: ${missing.map((d) => d.route).join(", ")}. Install pinned npm dependencies and restart.`,
);
async function verifyRoute(d) {
  const f = byRoute.get(d.route);
  const r = await serveFont(f, new Request("http://localhost" + d.route));
  assert.equal(r.status, 200, d.route);
  const bytes = Buffer.from(await r.arrayBuffer());
  assert.equal(r.headers.get("content-type"), "font/woff2", d.route);
  assert.equal(r.headers.get("content-length"), String(bytes.length), d.route);
  assert.equal(r.headers.get("etag"), f.etag, d.route);
  assert.equal(bytes.toString("ascii", 0, 4), "wOF2", d.route);
  assert.equal(bytes.readUInt32BE(8), bytes.length, d.route);
  assert.equal(
    f.etag,
    `"${createHash("sha256").update(bytes).digest("hex")}"`,
    d.route,
  );
}
// Keep at most four open streams and hashing buffers in flight.
const routes = expected.values();
async function worker() {
  for (const route of routes) await verifyRoute(route);
}
await Promise.all(Array.from({ length: 4 }, worker));
console.log(
  `Verified ${expected.length} font routes, headers and content hashes.`,
);

const require = createRequire(import.meta.url);
for (const [dependency, notice] of [
  ["@fontsource-variable/eb-garamond", "eb-garamond"],
  ["@fontsource-variable/noto-serif-sc", "noto-serif-sc"],
]) {
  const manifest = require.resolve(dependency + "/package.json");
  const original = readFileSync(join(dirname(manifest), "LICENSE"));
  const bundled = readFileSync(
    new URL("../fonts/" + notice + "/OFL.txt", import.meta.url),
  );
  assert.deepEqual(
    bundled,
    original,
    "Keep the original copyright and license for " + dependency,
  );
}
console.log(
  "Verified the bundled Fontsource license against the installed packages.",
);
