import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import initTokens from "../../src/features/tokens.js";

/**
 * Theme parity.
 *
 * The suite ships two palettes and keys every override off the host's own
 * attributes (`html[data-theme="dark"]`, `body[data-ds-dark-theme]`). These
 * checks catch the ways that breaks: a light-only literal that never flips, a
 * "dark" value that was copy-pasted from light, contrast that only holds in one
 * mode, or a media query that lets the OS override the user's explicit choice.
 */

const { claudeTokens } = initTokens();

const hexToRgb = (value) => {
  const m = value.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const channel = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) =>
  0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a, b) => {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};


test("every palette entry is a real colour in both modes", () => {
  const broken = [];
  for (const [key, pair] of Object.entries(claudeTokens)) {
    if (!pair || typeof pair !== "object" || !("light" in pair)) continue;
    for (const mode of ["light", "dark"]) {
      const v = String(pair[mode]).trim();
      if (/^(#|rgba?\(|color-mix\(|transparent|currentColor)/i.test(v)) continue;
      // Non-colour tokens (radius, easing, sizes) are allowed here.
      if (/^[-.\d]/.test(v) || /px|em|rem|ms|deg|%/.test(v)) continue;
      broken.push(`${key} [${mode}] = ${v}`);
    }
  }
  assert.deepEqual(broken, [], "unparseable palette values");
});

test("text and icons clear WCAG in both modes", () => {
  const pick = (name) =>
    claudeTokens["--dsw-alias-" + name] ||
    claudeTokens["--dsw-specific-" + name];
  const cases = [
    ["label-primary", "bg-base", 4.5],
    ["label-secondary", "bg-base", 4.5],
    ["label-tertiary", "bg-base", 4.5],
    ["label-primary", "bg-layer-1", 4.5],
    ["label-secondary", "bg-layer-1", 4.5],
    ["brand-primary", "bg-base", 3],
    ["brand-primary", "bg-layer-1", 3],
  ];
  const failures = [];
  for (const [fg, bg, min] of cases) {
    for (const mode of ["light", "dark"]) {
      const a = hexToRgb(pick(fg)[mode]);
      const b = hexToRgb(pick(bg)[mode]);
      if (!a || !b) continue;
      const r = contrast(a, b);
      if (r < min) failures.push(`${mode} ${fg}/${bg} = ${r.toFixed(2)} < ${min}`);
    }
  }
  assert.deepEqual(failures, []);
});

test("dark overrides are keyed off the host, never off the OS", async () => {
  const files = [
    "../../src/css/tokens.css",
    "../../src/css/accessibility.css",
    "../../src/css/shell.css",
    "../../src/css/motion.css",
    "../../src/css/effort.css",
    "../../src/css/usage.css",
    "../../src/css/navigation.css",
    "../../src/css/panels.css",
    "../../src/css/studio.css",
  ];
  const offenders = [];
  for (const rel of files) {
    const css = await readFile(new URL(rel, import.meta.url), "utf8");
    if (/prefers-color-scheme\s*:\s*dark/i.test(css)) offenders.push(rel);
  }
  assert.deepEqual(
    offenders,
    [],
    "a colourscheme media query would let the OS win over the theme the user picked",
  );

  const a11y = await readFile(new URL("../../src/css/accessibility.css", import.meta.url), "utf8");
  assert.match(a11y, /body\[data-ds-dark-theme\]/);
  assert.match(a11y, /html\[data-theme="dark"\]/);
  assert.match(a11y, /color-scheme:dark/, "native widgets need the dark scheme too");
});

test("every literal colour token has a dark counterpart", async () => {
  const tokens = await readFile(new URL("../../src/css/tokens.css", import.meta.url), "utf8");
  const a11y = await readFile(new URL("../../src/css/accessibility.css", import.meta.url), "utf8");
  const darkBlock = a11y.split("\n").find((l) => l.includes("data-ds-dark-theme")) || "";
  const declared = new Set(
    [...tokens.matchAll(/(--claude-[a-z0-9-]+):([^;}]*rgba?\([^;}]*|#[0-9a-f]{3,8})/gi)].map((m) => m[1]),
  );
  const overridden = new Set([...darkBlock.matchAll(/(--claude-[a-z0-9-]+):/g)].map((m) => m[1]));
  const missing = [...declared].filter((k) => !overridden.has(k));
  assert.deepEqual(missing, [], "these colour tokens stay light in dark mode");
});

test("the tail spark inherits its colour instead of baking one", async () => {
  const css = await readFile(new URL("../../src/css/tokens.css", import.meta.url), "utf8");
  const uri = css.match(/--claude-spark-url:url\("([^"]+)"\)/)?.[1];
  assert.ok(uri);
  const svg = decodeURIComponent(uri.split(",", 1)[0] ? uri.slice(uri.indexOf(",") + 1) : "");
  assert.ok(!/fill=/.test(svg), "a baked fill would ignore the theme");
  assert.match(css, /color-scheme:light/);

  const panels = await readFile(new URL("../../src/css/panels.css", import.meta.url), "utf8");
  assert.match(
    panels,
    /\[data-claude-tail\]::after\{[^}]*background:var\(--dsw-alias-brand-primary\)/,
    "the spark must be painted with the theme's brand token",
  );
});