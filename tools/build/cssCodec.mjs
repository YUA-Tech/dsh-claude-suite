// CSS dictionary shared by the build and the bundle-level tests.
// The same list is embedded in each built bundle; expandCss() restores the CSS.
export const cssWords = [
  ":is([data-cs-rail-column=sidebar],[class*=_sidebarCol])",
  "button[role=switch][aria-checked]:is(.csp-switch,[class*=_switch])",
  ":is(body[data-ds-dark-theme],html[data-theme=dark])",
  "var(--claude-radius-", "[data-cap-", "--sw-",
  "var(--dsw-alias-", "[data-csb-", "!important", "color-mix(in srgb,",
  "[data-composer-", "[data-shortcut-", "[data-chat-", "[class*=",
  "background:", "box-shadow:", "transition:", "align-items:", "font-size:",
  "vertical-align:", "font-weight:", "pointer-events:", "justify-content:",
  "var(--claude-depth-", "var(--motion-", "var(--e-out", "corner-shape:var(--claude-corner-shape)",
  "transform:", "display:flex", "position:absolute", "min-width:", "opacity:",
  "label-primary)", "label-secondary)", "brand-primary)", "forced-colors:",
  "transparent)", "border-radius:", "var(--claude-solid-", "var(--usage-",
  "prefers-reduced-motion:no-preference", ":focus-visible",
  "[data-cs-disabled~=", "rgba(61,52,39,", "rgba(12,10,8,",
  "box-sizing:border-box", "[data-cs-paused]",
  "border-color:", "cubic-bezier(.22,1,.36,1)", "html[data-theme=dark]",
  "white-space:nowrap", "data-ds-dark-theme", "overflow:hidden",
  "var(--claude-", "-claude-", ".csb-", "[data", "var(-", "}nav.csb", "-motion", "button", "padding", "modal=settings", ".claude-effort", "height:", "background-c", "conversation", "color:", "usage",
  "group-part=response]", "border", "active", "calc(", "#root", ":not(", "sidebar", "hover", "display:",
];

// A backtick and one key encode each token without touching CSS at-rules.
export const cssChars = "@#&*;,|HGPc+=^EOQW92zdgpY78e?_sk0bjlafZ35r~mihtnqxywvuBACDSNIT%!U6:RFoVXJKL1M4";

export function makeLookup(words, chars) {
  const table = [];
  for (let i = 0; i < words.length; i++) table[chars.charCodeAt(i)] = words[i];
  return table;
}
const lookup = makeLookup(cssWords, cssChars);

export function expandCss(text) {
  return text.replace(/`(.)/g, (pair, key) => lookup[key.charCodeAt(0)] ?? pair);
}

export function encodeCss(text) {
  let packed = text;
  cssWords.forEach((word, i) => {
    const key = cssChars[i];
    packed = packed.replaceAll(word, "`" + key);
  });
  if (expandCss(packed) !== text) throw Error("CSS dictionary collision");
  return packed;
}
