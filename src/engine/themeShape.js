import { alignRings, resample, morphPoints, pathFromPoints } from "./iconMorph.js";

/**
 * Theme glyph body: a stroked disc that becomes a crescent.
 *
 * Resample both closed outlines to equal vertex counts for interpolation.
 *
 * Authored in the 16-unit box the toggle's SVG uses, so `pathFromPoints` is asked
 * for no scaling.
 */

const VIEW = 16;
const CENTER = VIEW / 2;
const R = 3.42; // outer body radius (the old stroked circle was r=3.35 + 0.64 stroke)
const BITE = 3.02; // radius of the circle that cuts the crescent
const OFFSET = 2.42; // how far that circle sits to the right
const VERTICES = 96;

const dist = (p, cx, cy) => Math.hypot(p[0] - cx, p[1] - cy);

function circleOutline(step = 0.09) {
  const out = [];
  const n = Math.max(24, Math.round((Math.PI * 2 * R) / step));
  for (let index = 0; index < n; index++) {
    const a = (index / n) * Math.PI * 2;
    out.push([CENTER + R * Math.cos(a), CENTER + R * Math.sin(a)]);
  }
  return out;
}

// Outer arc where the body is *outside* the bite, then the bite's own arc where it
// is *inside* the body, walked backwards. Concatenating the two gives one simple
// closed ring — the crescent — with no self-intersection.
function crescentOutline(step = 0.06) {
  const bx = CENTER + OFFSET;
  const by = CENTER;
  const outer = [];
  const nOut = Math.max(48, Math.round((Math.PI * 2 * R) / step));
  for (let index = 0; index < nOut; index++) {
    const a = (index / nOut) * Math.PI * 2;
    const p = [CENTER + R * Math.cos(a), CENTER + R * Math.sin(a)];
    if (dist(p, bx, by) > BITE) outer.push(p);
  }
  const inner = [];
  const nIn = Math.max(48, Math.round((Math.PI * 2 * BITE) / step));
  for (let index = 0; index < nIn; index++) {
    const a = (index / nIn) * Math.PI * 2;
    const p = [bx + BITE * Math.cos(a), by + BITE * Math.sin(a)];
    if (dist(p, CENTER, CENTER) < R) inner.push(p);
  }
  return outer.concat(inner.reverse());
}

export const THEME_SUN = Object.freeze(resample(circleOutline(), VERTICES));
export const THEME_MOON = Object.freeze(
  alignRings(THEME_SUN, resample(crescentOutline(), VERTICES)),
);

export const FALLBACK_THEME_RAYS = Object.freeze([
  "M8 1.55v1.3",
  "M8 13.15v1.3",
  "M1.55 8h1.3",
  "M13.15 8h1.3",
  "M3.44 3.44l.92.92",
  "M11.64 11.64l.92.92",
  "M12.56 3.44l-.92.92",
  "M4.36 11.64l-.92.92",
]);

const SVG_NS = "http://www.w3.org/2000/svg";
const hostGlyphCache = new WeakMap();

export function themeShapeAt(t) {
  return pathFromPoints(morphPoints(THEME_SUN, THEME_MOON, t), 1);
}

/**
 * Sample `count` evenly spaced points along a closed SVG path using the DOM's
 * geometry engine (`getTotalLength` / `getPointAtLength`).
 */
function sampleClosedSvgPath(pathEl, d, doc, count = VERTICES) {
  let probe = pathEl;
  let len = 0;
  try {
    if (typeof probe?.getTotalLength === "function") len = probe.getTotalLength();
  } catch {
    len = 0;
  }
  if (!(len > 0) && doc?.createElementNS) {
    try {
      probe = doc.createElementNS(SVG_NS, "path");
      probe.setAttribute("d", d);
      if (typeof probe.getTotalLength === "function") len = probe.getTotalLength();
    } catch {
      len = 0;
    }
  }
  if (!(len > 0) || typeof probe?.getPointAtLength !== "function") return null;
  const pts = new Array(count);
  for (let index = 0; index < count; index++) {
    const pointAtLength = probe.getPointAtLength((index / count) * len);
    if (!pointAtLength || !Number.isFinite(pointAtLength.x) || !Number.isFinite(pointAtLength.y)) return null;
    pts[index] = [pointAtLength.x, pointAtLength.y];
  }
  return pts;
}

function detectHeaderWeight(doc) {
  try {
    const icons = doc?.querySelectorAll?.(
      'header [class*="_headerUtilities"] svg[data-icon], [data-conversation-header-corner] svg[data-icon]',
    );
    if (icons) {
      for (const svg of icons) {
        const name = svg.getAttribute?.("data-icon") || "";
        if (name.endsWith("-regular")) return ["regular", "medium"];
        if (name.endsWith("-medium")) return ["medium", "regular"];
      }
    }
  } catch {}
  return ["medium", "regular"];
}

let cachedFallbackDescriptor = null;

function fallbackDescriptor() {
  if (cachedFallbackDescriptor) return cachedFallbackDescriptor;
  const sunBodyD = themeShapeAt(0);
  const moonBodyD = themeShapeAt(1);
  cachedFallbackDescriptor = Object.freeze({
    fromHost: false,
    weight: "fallback",
    viewBox: "0 0 16 16",
    strokeWidth: 1.28,
    rays: FALLBACK_THEME_RAYS,
    sunBodyD,
    moonBodyD,
    shapeAt: themeShapeAt,
  });
  return cachedFallbackDescriptor;
}

/**
 * Resolve DSH's live mounted `<symbol>` sun and moon icons for `doc` so static
 * states render native DSH artwork verbatim while transitions vertex-morph
 * smoothly across aligned 96-vertex rings.
 */
export function resolveHostThemeGlyphs(doc, { preferWeight = "auto" } = {}) {
  if (!doc || typeof doc.getElementById !== "function") return fallbackDescriptor();
  const weights =
    preferWeight === "regular"
      ? ["regular", "medium"]
      : preferWeight === "medium"
        ? ["medium", "regular"]
        : detectHeaderWeight(doc);

  let lightSym = null;
  let darkSym = null;
  let pickedWeight = "";
  for (const w of weights) {
    const elementById = doc.getElementById(`dsw-icon-light-outline-${w}`);
    const d = doc.getElementById(`dsw-icon-dark-outline-${w}`);
    if (elementById && d) {
      lightSym = elementById;
      darkSym = d;
      pickedWeight = w;
      break;
    }
  }
  if (!lightSym || !darkSym) return fallbackDescriptor();

  let docCache = hostGlyphCache.get(doc);
  if (!docCache) {
    docCache = new Map();
    hostGlyphCache.set(doc, docCache);
  }
  if (docCache.has(pickedWeight)) return docCache.get(pickedWeight);

  const lightPaths = Array.from(lightSym.querySelectorAll?.("path") || []);
  const darkPaths = Array.from(darkSym.querySelectorAll?.("path") || []);
  if (!lightPaths.length || !darkPaths.length) return fallbackDescriptor();

  const sunBodyEl =
    lightPaths.find((p) => /[Zz]\s*$/.test(p.getAttribute?.("d") || "")) || lightPaths[0];
  const sunBodyD = sunBodyEl?.getAttribute?.("d") || "";
  const rays = lightPaths
    .filter((p) => p !== sunBodyEl)
    .map((p) => p.getAttribute?.("d") || "")
    .filter(Boolean);
  const moonBodyEl =
    darkPaths.find((p) => /[Zz]\s*$/.test(p.getAttribute?.("d") || "")) || darkPaths[0];
  const moonBodyD = moonBodyEl?.getAttribute?.("d") || "";
  if (!sunBodyD || !moonBodyD) return fallbackDescriptor();

  const rawSun = sampleClosedSvgPath(sunBodyEl, sunBodyD, doc, VERTICES);
  const rawMoon = sampleClosedSvgPath(moonBodyEl, moonBodyD, doc, VERTICES);
  if (!rawSun || !rawMoon) return fallbackDescriptor();

  const sunRing = Object.freeze(resample(rawSun, VERTICES));
  const moonRing = Object.freeze(alignRings(sunRing, resample(rawMoon, VERTICES)));
  const viewBox = lightSym.getAttribute?.("viewBox") || darkSym.getAttribute?.("viewBox") || "0 0 16 16";
  const parsedStroke = Number(
    lightSym.getAttribute?.("stroke-width") || darkSym.getAttribute?.("stroke-width") || "",
  );
  const strokeWidth = Number.isFinite(parsedStroke) && parsedStroke > 0
    ? parsedStroke
    : pickedWeight === "regular"
      ? 1
      : 1.3;

  const frozenRays = Object.freeze(rays);
  const descriptor = Object.freeze({
    fromHost: true,
    weight: pickedWeight,
    viewBox,
    strokeWidth,
    rays: frozenRays,
    sunBodyD,
    moonBodyD,
    sunRing,
    moonRing,
    shapeAt(t) {
      const k = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 1;
      if (k <= 0) return sunBodyD;
      if (k >= 1) return moonBodyD;
      return pathFromPoints(morphPoints(sunRing, moonRing, k), 1);
    },
  });
  docCache.set(pickedWeight, descriptor);
  return descriptor;
}