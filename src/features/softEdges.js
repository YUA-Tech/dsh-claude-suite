// App-wide smooth material and focus normaliser: computed-style driven,
// class-name agnostic.
//
// The host rebuilds its CSS-module hashes on every release, so a rule written
// against `._7qxJPq_stepper` silently stops matching and controls or focused
// elements fall back to the host's hard 1px border or hard outline. This module
// reads what is actually painted across live UI surfaces and on real-time
// `focusin`, stamping `data-claude-soft` and `data-claude-soft-focus` so
// `soft-material.css` replaces hard edges and hard focus lines with squircle
// smoothing and the suite's three-layer soft shadows.
//
// Marks are sticky. The CSS that answers a mark is what removes the border or
// outline, so re-reading the element afterwards would see "no edge" and undo
// it; an element is therefore marked once and released only by leaving the DOM.

import { EXTRA_PANEL_SELECTORS } from "../engine/surfaces.js";

const SOFT = "data-claude-soft";
const SOFT_FOCUS = "data-claude-soft-focus";
const SOFT_EXEMPT = "data-claude-soft-exempt";
const SETTINGS_ROOT = '[data-shortcut-modal="settings"]';
const ROOT_SELECTOR = [
  SETTINGS_ROOT,
  "[data-composer-card]",
  '[role="dialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  "[data-context-menu]",
  "[data-claude-composer-menu]",
  "[data-plugin-panel]",
  '[data-testid="task-manager-page"]',
  "[data-global-panel]",
  "[data-rightbar-col]",
  "[data-files-page]",
  EXTRA_PANEL_SELECTORS,
  '[data-chat-flow-kind="assistant-step"]',
  '[data-chat-flow-kind="turn-tail"]',
  '[data-chat-flow-kind="user"]',
  "nav.csb",
  "#root header",
].join(",");
const SURFACE_ROOTS =
  '[data-composer-card],[role="dialog"],[role="menu"],[role="listbox"],[data-context-menu],[data-claude-composer-menu]';
const SHELL_SELECTOR =
  '[data-composer-card],.csb-search,[class*="_stepper"],[class*="_selector"],[data-claude-soft]';
const OWN =
  ".cs-studio,.csp-card,.csp-body,.csp-section,.csp-pills,.csp-btn,.csp-pill,.csp-switch,.csp-field,.csp-input,.csp-pre,.csp-actions,.csp-details,.csp-model,.claude-effort-card";
const STREAM_PROSE =
  '[data-streaming],[class*="_markdown"],[data-code-block-banner],pre';
const STRUCTURAL =
  /_(overlay|mask|scrim|backdrop|rail|nav|navlist|list|scroll|viewport|dialog|modal|sidebar|drawer|toolbar|divider|separator|skeleton)\b/i;
const STRUCTURAL_ROLES = new Set([
  "dialog",
  "menu",
  "menubar",
  "tablist",
  "navigation",
  "separator",
  "presentation",
  "none",
]);
const SKIP_TAGS = new Set([
  "SVG",
  "PATH",
  "CIRCLE",
  "RECT",
  "LINE",
  "POLYLINE",
  "POLYGON",
  "ELLIPSE",
  "G",
  "DEFS",
  "CLIPPATH",
  "MASK",
  "USE",
  "STOP",
  "LINEARGRADIENT",
  "RADIALGRADIENT",
  "BR",
  "WBR",
  "HR",
  "IMG",
  "PICTURE",
  "SOURCE",
  "CANVAS",
  "VIDEO",
  "AUDIO",
  "TRACK",
  "SCRIPT",
  "STYLE",
  "TEMPLATE",
  "SLOT",
  "OPTION",
  "OPTGROUP",
  "PRE",
  "CODE",
  "KBD",
  "TABLE",
  "THEAD",
  "TBODY",
  "TFOOT",
  "TR",
  "TH",
  "TD",
]);
const SKIP_INPUT_TYPES =
  /^(checkbox|radio|range|color|file|submit|button|reset|image)$/;
const CONTROL_TAGS = new Set(["INPUT", "SELECT", "TEXTAREA", "BUTTON", "A"]);
const CONTROL_ROLES = new Set([
  "button",
  "combobox",
  "spinbutton",
  "listbox",
  "textbox",
  "searchbox",
  "slider",
  "menuitem",
  "menuitemradio",
  "option",
  "tab",
  "treeitem",
]);
const SIDES = ["Top", "Right", "Bottom", "Left"];

/**
 * Alpha of a computed colour string.
 *
 * Chromium answers `rgb()`, `rgba()` or `color(srgb …)`; anything unrecognised
 * counts as painted so an exotic host colour is never mistaken for "no edge".
 *
 * @param {string} color - computed border or outline colour.
 * @returns {number} 0…1.
 */
export function alphaOf(color) {
  const value = String(color ?? "").trim();
  if (!value || value === "transparent") return 0;
  const rgb = value.match(/rgba?\(([^)]+)\)/i);
  const parts = (
    rgb ? rgb[1] : value.match(/color\(srgb\s+([^)]+)\)/i)?.[1] ?? ""
  )
    .split(/[\s,/]+/)
    .filter(Boolean);
  if (!parts.length) return 1;
  const alpha = parts.length > 3 ? parseFloat(parts[3]) : 1;
  return Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1;
}

/**
 * Does this computed style paint a hard edge on all four sides, or an inset
 * zero-blur hairline box-shadow frame (as used by DSH outline buttons)?
 *
 * One-sided lines (row dividers, tab underlines) are deliberately left alone:
 * they are structure, not a control outline.
 *
 * @param {CSSStyleDeclaration} style - computed style of one element.
 * @returns {boolean} true when a visible hairline/solid border or inset ring is painted.
 */
export function hasHardEdge(style) {
  if (!style) return false;
  let allSides = true;
  for (const side of SIDES) {
    const width = parseFloat(style["border" + side + "Width"]);
    if (!(width >= 0.45) || alphaOf(style["border" + side + "Color"]) < 0.06) {
      allSides = false;
      break;
    }
  }
  if (allSides) return true;
  const shadow = String(style.boxShadow ?? "").trim();
  if (!shadow || shadow === "none") return false;
  for (const rawLayer of splitShadowLayers(shadow)) {
    const layer = rawLayer.trim();
    if (!layer || !/\binset\b/i.test(layer)) continue;
    const colorMatch = layer.match(/(?:rgba?|hsla?|oklch|oklab|color)\([^)]*\)|#[0-9a-f]{3,8}\b/i);
    if (colorMatch && alphaOf(colorMatch[0]) < 0.06) continue;
    const stripped = layer
      .replace(/(?:rgba?|hsla?|oklch|oklab|color)\([^)]*\)/gi, " ")
      .replace(/#[0-9a-f]{3,8}\b/gi, " ");
    const lengths = stripped.match(/-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em)?/gi);
    if (!lengths || lengths.length < 4) continue;
    const offX = parseFloat(lengths[0]);
    const offY = parseFloat(lengths[1]);
    const blur = parseFloat(lengths[2]);
    const spread = parseFloat(lengths[3]);
    if (offX === 0 && offY === 0 && blur === 0 && spread >= 0.45 && spread <= 2.5) {
      return true;
    }
  }
  return false;
}

function splitShadowLayers(shadow) {
  const layers = [];
  let depth = 0,
    start = 0;
  for (let index = 0; index < shadow.length; index++) {
    const ch = shadow[index];
    if (ch === "(") depth++;
    else if (ch === ")" && depth > 0) depth--;
    else if (ch === "," && depth === 0) {
      layers.push(shadow.slice(start, index));
      start = index + 1;
    }
  }
  layers.push(shadow.slice(start));
  return layers;
}

/**
 * Does this computed style paint a hard focus outline or zero-blur spread ring?
 *
 * @param {CSSStyleDeclaration} style - computed style of one element.
 * @returns {boolean} true when outline is visible or box-shadow includes a 0-blur ring.
 */
export function hasHardFocus(style) {
  if (!style) return false;
  const outlineStyle = String(style.outlineStyle ?? "").trim().toLowerCase();
  const outlineWidth = parseFloat(style.outlineWidth);
  if (
    outlineStyle &&
    outlineStyle !== "none" &&
    outlineWidth >= 1 &&
    alphaOf(style.outlineColor) >= 0.06
  ) {
    return true;
  }
  const shadow = String(style.boxShadow ?? "").trim();
  if (!shadow || shadow === "none") return false;
  for (const rawLayer of splitShadowLayers(shadow)) {
    const layer = rawLayer.trim();
    if (!layer || /\binset\b/i.test(layer)) continue;
    const stripped = layer
      .replace(/(?:rgba?|hsla?|oklch|oklab|color)\([^)]*\)/gi, " ")
      .replace(/#[0-9a-f]{3,8}\b/gi, " ");
    const lengths = stripped.match(/-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em)?/gi);
    if (!lengths || lengths.length < 4) continue;
    const blur = parseFloat(lengths[2]);
    const spread = parseFloat(lengths[3]);
    if (blur === 0 && spread > 0) return true;
  }
  return false;
}

export default function initSoftEdges(cseModule) {
  const { MUTATION_CHILD, MUTATION_ATTR } = cseModule;
  function installSoftEdges({ env, domBus, cse }) {
    const doc = env.document;
    if (!doc?.querySelectorAll || typeof env.getComputedStyle != "function")
      return () => {};
    let disposed = false,
      frame = 0;
    const classOf = (el) => {
      const value = el.className;
      return typeof value == "string" ? value : (value?.baseVal ?? "");
    };
    function isExempt(el) {
      return (
        !el ||
        el.nodeType !== 1 ||
        el.hasAttribute?.(SOFT_EXEMPT) ||
        !!el.closest?.(`[${SOFT_EXEMPT}]`) ||
        !!el.closest?.(OWN) ||
        !!el.closest?.(STREAM_PROSE)
      );
    }
    function excluded(el, root) {
      if (el === root || el.hasAttribute?.(SOFT)) return true;
      const tag = String(el.tagName || "").toUpperCase();
      if (SKIP_TAGS.has(tag) || el.namespaceURI === "http://www.w3.org/2000/svg")
        return true;
      if (el.closest?.("[data-csb-offscreen]")) return true;
      if (isExempt(el)) return true;
      if (STRUCTURAL.test(classOf(el))) return true;
      if (tag === "SPAN" && (el.hasAttribute?.("data-tone") || /_tag\b/i.test(classOf(el)))) return true;
      const role = el.getAttribute?.("role");
      if (role && (STRUCTURAL_ROLES.has(role) || role === "switch")) return true;
      if (el.tagName === "INPUT") {
        const type = (el.getAttribute?.("type") || "").toLowerCase();
        if (SKIP_INPUT_TYPES.test(type)) return true;
      }
      if (
        (tag === "DIV" || tag === "LABEL") &&
        el.children?.length === 1 &&
        el.firstElementChild?.tagName === "INPUT" &&
        !/_(stepper|search|searchField|selector)\b/i.test(classOf(el))
      ) {
        const childType = (
          el.firstElementChild.getAttribute?.("type") || ""
        ).toLowerCase();
        if (!SKIP_INPUT_TYPES.test(childType)) return true;
      }
      return false;
    }
    const tier = (el, rect) => {
      if (el.matches?.("[data-composer-card]")) return "card";
      if (CONTROL_TAGS.has(el.tagName)) return "control";
      const role = el.getAttribute?.("role");
      if (role && CONTROL_ROLES.has(role)) return "control";
      if (el.hasAttribute?.("aria-haspopup")) return "control";
      return !rect || rect.height <= 56 ? "control" : "card";
    };
    // Browser containment is authoritative. Never probe descendant geometry
    // to determine whether a measured conversation turn is outside the viewport.
    const skipped = new WeakSet(), deferred = new WeakSet();
    function visibilityChanged(event) {
      const turn = event.target;
      if (!turn?.hasAttribute?.("data-cse-history-measured")) return;
      if (event.skipped) skipped.add(turn);
      else {
        skipped.delete(turn);
        if (deferred.delete(turn) && turn.isConnected) {
          dirty.add(turn);
          queue();
        }
      }
    }
    function isInactiveTurn(el) {
      if (!el || el.hasAttribute?.("data-streaming")) return true;
      if (!skipped.has(el)) return false;
      if (!el.hasAttribute("data-cse-history-measured")) {
        skipped.delete(el);
        deferred.delete(el);
        return false;
      }
      deferred.add(el);
      return true;
    }
    function collectRoots() {
      const roots = [];
      const seen = new Set();
      for (const el of doc.querySelectorAll(ROOT_SELECTOR) || []) {
        if (el && !seen.has(el) && !isInactiveTurn(el)) {
          seen.add(el);
          roots.push(el);
        }
      }
      const settings = doc.querySelector?.(SETTINGS_ROOT);
      if (settings && !seen.has(settings)) {
        seen.add(settings);
        roots.push(settings);
      }
      return roots;
    }
    // A new surface is discovered once. Subsequent batches keep only the
    // affected surface roots, never all records or detached subtrees.
    const dirty = new Set();
    // Keep discovery local to a single DOM Bus record, including portals
    // mounted directly under body. Never keep a detached node after flush.
    const additions = new WeakMap();
    function discover(record) {
      let found = additions.get(record);
      if (found) return found;
      found = [];
      for (const node of record.addedNodes || []) {
        if (node.nodeType !== 1) continue;
        if (node.matches?.(ROOT_SELECTOR) && !isInactiveTurn(node)) found.push(node);
        if (node.firstElementChild) {
          for (const child of node.querySelectorAll(ROOT_SELECTOR)) {
            if (!isInactiveTurn(child)) found.push(child);
            if (found.length > 24) break;
          }
        }
        if (found.length > 24) break;
      }
      additions.set(record,found);
      return found;
    }
    let full = true;
    function hidden() {
      return cse?.paused?.() || doc.hidden || doc.visibilityState === "hidden";
    }
    function sliding() {
      return !!doc.querySelector?.("[data-cs-rail-slide]");
    }
    function onSlideEnd() {
      if (!disposed && !hidden() && (full || dirty.size)) queue();
    }
    function closest(record, el, selector) {
      return domBus?.recordClosest ? domBus.recordClosest(record,selector) : el?.closest?.(selector);
    }
    function invalidate(records) {
      if (disposed) return;
      if (hidden() || !records?.length) full = true;
      if (!full) for (const record of records) {
        if (foldMetadata(record)) continue;
        const target = domBus?.mutationElement?.(record) ?? record.target;
        const root = closest(record,target,ROOT_SELECTOR);
        if (root) dirty.add(root);
        // DOM Bus passes the entire batch after the first matching record.
        // An unrelated attribute outside our roots must never trigger a page scan.
        else if (record.type !== "childList") continue;
        if (record.type === "childList") {
          for (const added of discover(record)) dirty.add(added);
        }

      }
      if (full) dirty.clear();
      queue();
    }
    function visibility() {
      if (hidden()) {
        if (frame) cse?.cancel?.(frame);
        frame = 0;
        dirty.clear();
        full = true;
      } else if (full || dirty.size) queue();
    }
    function scan() {
      frame = 0;
      if (disposed) return;
      if (hidden()) { full = true; dirty.clear(); return; }
      if (sliding()) return;
      const roots = full ? collectRoots() : [...dirty].filter(el => el.isConnected !== false);
      full = false;
      dirty.clear();
      if (!roots.length) return;
      // Read everything first: marking changes style, and a style read in the
      // middle of the writes would force a recalculation per element.
      const pending = [],
        shells = new Set(), seen = new Set(), surfaces = new Set(roots);
      for (const root of roots) {
        if (isInactiveTurn(root) || root.parentElement?.closest?.("[data-step-process-body][hidden]")) continue;
        if (
          root.matches?.(SURFACE_ROOTS) &&
          !root.hasAttribute?.(SOFT) &&
          !isExempt(root) &&
          hasHardEdge(env.getComputedStyle(root))
        ) {
          const rect = root.getBoundingClientRect?.();
          if (rect && rect.width >= 1 && rect.height >= 1) {
            const value = root.matches?.("[data-composer-card]")
              ? "card"
              : "surface";
            pending.push([root, value]);
          }
        }
        for (const el of root.querySelectorAll?.("*") || []) {
          if (seen.has(el)) continue;
          seen.add(el);
          if (surfaces.has(el) && el.matches?.(SURFACE_ROOTS)) continue;
          if (excluded(el, root)) continue;
          if (el.closest?.('[data-claude-soft="control"]')) continue;
          let ancestor = el.parentElement,
            nested = false;
          while (ancestor && ancestor !== root) {
            if (shells.has(ancestor)) {
              nested = true;
              break;
            }
            ancestor = ancestor.parentElement;
          }
          if (nested) continue;
          if (!hasHardEdge(env.getComputedStyle(el))) continue;
          const rect = el.getBoundingClientRect?.();
          if (!rect || rect.width < 1 || rect.height < 1) continue;
          const value = tier(el, rect);
          if (value === "control") shells.add(el);
          pending.push([el, value]);
        }
      }
      for (const [el, value] of pending)
        if (el.getAttribute(SOFT) !== value) el.setAttribute(SOFT, value);
    }
    function enforceFocus(event) {
      if (disposed) return;
      const target = event?.target;
      if (isExempt(target)) return;
      const shell = target.closest?.(SHELL_SELECTOR);
      const candidate = shell && !isExempt(shell) ? shell : target;
      const style = env.getComputedStyle(candidate);
      const rect = candidate.getBoundingClientRect?.();
      const focusTier = tier(candidate, rect);
      if (
        !candidate.hasAttribute?.(SOFT_FOCUS) &&
        (hasHardFocus(style) ||
          (candidate !== target && hasHardFocus(env.getComputedStyle(target))))
      ) {
        candidate.setAttribute(SOFT_FOCUS, focusTier);
      }
      if (
        !candidate.hasAttribute?.(SOFT) &&
        candidate.getAttribute?.("role") !== "switch" &&
        hasHardEdge(style)
      ) {
        if (!rect || (rect.width >= 1 && rect.height >= 1)) {
          candidate.setAttribute(SOFT, focusTier);
        }
      }
    }
    function queue() {
      if (disposed || frame || hidden() || sliding()) return;
      frame = cse?.schedule?.(scan, "low") || 0;
      if (!frame) scan();
    }
    // Nested rows receive a hidden mutation per step when the whole turn folds.
    // Their borders do not change. Newly mounted controls still use childList.
    // Only the hiding half of a fold is metadata. Removing hidden (or
    // data-turn-process-hidden) reveals content that may need a fresh scan.
    function foldMetadata(record) {
      if (record.attributeName === "data-turn-process-hidden")
        return record.target?.hasAttribute?.("data-turn-process-hidden") === true;
      return record.attributeName === "hidden" &&
        record.target?.hasAttribute?.("hidden") === true &&
        record.target.closest?.("[data-step-process-content]") != null &&
        record.target.hasAttribute?.("data-turn-process-member") === true;
    }
    function relevant(record) {
      if (foldMetadata(record) || record.attributeName === SOFT || record.attributeName === SOFT_FOCUS) return false;
      const el = domBus?.mutationElement?.(record) ?? record.target;
      if (el?.nodeType === 1) {
        if (record.attributeName === "data-streaming") {
          return !el.hasAttribute?.("data-streaming") && !!closest(record, el, ROOT_SELECTOR);
        }
        if (
          closest(record, el, "[data-csb-offscreen]") ||
          closest(record, el, STREAM_PROSE) ||
          closest(record, el, OWN)
        ) {
          return false;
        }
        if (closest(record, el, ROOT_SELECTOR)) return true;
      }
      if (record.type !== "childList") return false;
      // Streaming markdown can append whole code blocks. Never search their
      // descendants for unrelated app surfaces.
      if (el?.nodeType === 1 && closest(record,el,"[data-chat-flow-key]")) return false;
      return discover(record).length > 0;
    }
    const unsubscribe =
      domBus?.subscribe?.(relevant, invalidate, MUTATION_CHILD | MUTATION_ATTR) ??
      (() => {});
    if (typeof doc.addEventListener === "function") {
      doc.addEventListener("visibilitychange", visibility);
      doc.addEventListener("focusin", enforceFocus, true);
      doc.addEventListener("contentvisibilityautostatechange", visibilityChanged, true);
    }
    const offActivity = cse?.onActivity?.(visibility);
    env.addEventListener?.("cs-rail-slide-end", onSlideEnd);
    queue();
    return () => {
      disposed = true;
      offActivity?.();
      unsubscribe();
      dirty.clear();
      doc.removeEventListener?.("visibilitychange", visibility);
      env.removeEventListener?.("cs-rail-slide-end", onSlideEnd);
      if (typeof doc.removeEventListener === "function") {
        doc.removeEventListener("focusin", enforceFocus, true);
        doc.removeEventListener("contentvisibilityautostatechange", visibilityChanged, true);
      }
      if (frame && cse?.cancel) cse.cancel(frame);
      frame = 0;
      // Marks are sticky while the module runs, so turning it off has to sweep
      // them: a leftover `data-claude-soft` would keep the soft material on.
      for (const el of doc.querySelectorAll(`[${SOFT}], [${SOFT_FOCUS}]`)) {
        el.removeAttribute?.(SOFT);
        el.removeAttribute?.(SOFT_FOCUS);
      }
    };
  }
  return installSoftEdges;
}
