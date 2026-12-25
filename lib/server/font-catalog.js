/**
 * Version-pinned font catalog served as static files (never inlined into client.js).
 * Keeping font binaries on immutable routes shrinks client parse cost and lets
 * the browser fetch only the faces the active view actually renders.
 *
 * Noto Serif SC Variable and EB Garamond Variable are installed as version-pinned
 * npm packages and served as unicode-range WOFF2 shards directly by the host.
 */
export const NOTO_SERIF_SC_VERSION = "5.3.2";
export const NOTO_PACKAGE = "@fontsource-variable/noto-serif-sc";
const NOTO_SUBSETS = [
  "4",
  "5",
  "6",
  ...Array.from({ length: 71 }, (_, i) => String(i + 21)),
  ...Array.from({ length: 23 }, (_, i) => String(i + 97)),
  "cyrillic",
  "vietnamese",
  "latin-ext",
  "latin",
];
export const NOTO_SERIF_SC_FILES = Object.freeze(
  NOTO_SUBSETS.map((subset) =>
    Object.freeze({
      id: `noto-serif-sc-${subset}`,
      route: `/claude-suite-font/noto-serif-sc-${NOTO_SERIF_SC_VERSION}-${subset}-wght-normal.woff2`,
      filename: `noto-serif-sc-${subset}-wght-normal.woff2`,
    }),
  ),
);
export const SOURCE_HAN_SHARDS = NOTO_SERIF_SC_FILES;

export const FONT_ROUTE = "/claude-suite-font/";
export const EB_GARAMOND_VERSION = "5.3.0";
export const EB_PACKAGE = "@fontsource-variable/eb-garamond";
const SUBSETS = [
  "cyrillic-ext",
  "cyrillic",
  "greek-ext",
  "greek",
  "vietnamese",
  "latin-ext",
  "latin",
];
export const EB_GARAMOND_FILES = Object.freeze(
  ["normal", "italic"].flatMap((style) =>
    SUBSETS.map((subset) =>
      Object.freeze({
        id: `eb-garamond-${subset}-${style}`,
        route: `/claude-suite-font/eb-garamond-${EB_GARAMOND_VERSION}-${subset}-${style}.woff2`,
        filename: `eb-garamond-${subset}-wght-${style}.woff2`,
      }),
    ),
  ),
);
