import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

/**
 * The tail spark must be Anthropic's own mark, not a star this suite drew.
 *
 * These assertions pin the *published* geometry and, more importantly, pin that
 * the two copies of it — the CSS custom property and the JS constant — are the
 * same bytes. The previous hand-drawn eight-point star survived because nothing
 * compared the two, so a silent divergence was possible.
 */

const CSS = new URL("../../src/css/tokens.css", import.meta.url);
const JS = new URL("../../src/features/tokens.js", import.meta.url);

// sha256 of the published Simple Icons "Claude" path, first 12 hex chars.
const PUBLISHED_SHA12 = "0442033dcc38";
const PUBLISHED_START = "m4.7144 15.9555";
const OLD_DRAWN_START = "M16 1.2L17.3 12.86";

const readPath = async () => {
  const src = await readFile(JS, "utf8");
  const m = src.match(/CLAUDE_SPARK_PATH =\s*\n?\s*"([^"]+)"/);
  assert.ok(m, "CLAUDE_SPARK_PATH must be a plain string literal");
  return m[1];
};

test("the spark is the published Claude outline, not a drawn star", async () => {
  const path = await readPath();
  const icon = await readFile(new URL("../../icon.svg", import.meta.url), "utf8");
  assert.equal(icon.match(/<path\b[^>]*\sd="([^"]+)"/)?.[1], path, "package icon differs from the shared outline");
  assert.ok(path.startsWith(PUBLISHED_START), `unexpected outline: ${path.slice(0, 24)}`);
  assert.ok(!path.includes(OLD_DRAWN_START), "the hand-drawn eight-point star is back");
  assert.equal(
    createHash("sha256").update(path).digest("hex").slice(0, 12),
    PUBLISHED_SHA12,
    "outline deviates from the published geometry",
  );
});

test("the mark keeps its own 24-unit box on both sides", async () => {
  const js = await readFile(JS, "utf8");
  const box = js.match(/CLAUDE_SPARK_VIEWBOX =\s*"([^"]+)"/);
  assert.ok(box, "CLAUDE_SPARK_VIEWBOX must be declared next to the outline");
  assert.equal(box[1], "0 0 24 24", "the outline is authored for a 24x24 box");

  const css = await readFile(CSS, "utf8");
  const m = css.match(/--claude-spark-url:url\("data:image\/svg\+xml,([^"]+)"\)/);
  assert.ok(m);
  const svg = decodeURIComponent(m[1]);
  const cssBox = svg.match(/viewBox="([^"]+)"/);
  assert.equal(cssBox?.[1], box[1], "the mask box and the constant box must agree");

  // Masks scale with the box, so a 24-unit mark drawn into an 18 px tail and a
  // 12 px nav dot both stay proportional; nothing here assumes 32 units.
  assert.ok(!/viewBox="0 0 32 32"/.test(svg), "the old 32-unit star box is still in the mask");
});

test("the CSS mask and the JS constant carry identical bytes", async () => {
  const path = await readPath();
  const css = await readFile(CSS, "utf8");
  const m = css.match(/--claude-spark-url:url\("data:image\/svg\+xml,([^"]+)"\)/);
  assert.ok(m, "--claude-spark-url must be an inline SVG data URI");

  const svg = decodeURIComponent(m[1]);
  assert.match(svg, /viewBox="0 0 24 24"/, "mask must use the mark's own box");
  const d = svg.match(/<path d="([^"]+)"\/>/);
  assert.ok(d, "the mask must contain exactly one path outline");
  assert.equal(d[1], path, "CSS and JS copies of the mark have drifted apart");
  assert.ok(!svg.includes('fill='), "the mask is recoloured by background, so it must stay unfilled");
});

test("every surface that shows the spark uses the shared property", async () => {
  const files = [
    "../../src/css/panels.css",
    "../../src/css/navigation.css",
    "../../src/css/studio.css",
  ];
  for (const rel of files) {
    const src = await readFile(new URL(rel, import.meta.url), "utf8");
    assert.ok(src.includes("var(--claude-spark-url)"), `${rel} must mask with the shared property`);
    assert.ok(!src.includes("M16 1.2"), `${rel} still draws its own star`);
  }
});

test("no JS surface pairs CLAUDE_SPARK_PATH with the legacy 32x32 viewBox", async () => {
  const { readdir } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const srcRoot = fileURLToPath(new URL("../../src", import.meta.url));
  const offenders = [];
  for (const rel of await readdir(srcRoot, {recursive:true})) {
    if (!rel.endsWith(".js")) continue;
    const src = await readFile(new URL(`../../src/${rel.replaceAll("\\", "/")}`, import.meta.url), "utf8");
    if (!src.includes("CLAUDE_SPARK_PATH")) continue;
    if (/viewBox\s*:\s*["']0 0 32 32["']/.test(src)) {
      offenders.push(rel.replaceAll("\\", "/"));
    }
  }
  assert.deepEqual(
    offenders,
    [],
    "CLAUDE_SPARK_PATH is authored for 0 0 24 24 and must use CLAUDE_SPARK_VIEWBOX",
  );
});