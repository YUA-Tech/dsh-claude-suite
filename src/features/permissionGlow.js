// Permission-mode selector: level detection plus one compatibility mark, every
// pixel belongs to CSS.
//
// The host renders the trigger as a plain button whose label is localised
// ("工作区内修改" / "Workspace write" / "danger-full-access" …) and carries no
// machine value, so the level is read from the text and written as
// `data-claude-perm`. Unknown text inside the composer slot falls back to the
// safe level; anywhere else it is left alone, so an unrelated control whose label
// happens to read "默认" never picks up a glow.
//
// The host clips that label (`overflow:hidden`, for the ellipsis), and an
// inherited text-shadow is painted by the label, so the clip would cut the
// bloom to the label box and leave a plate behind the glyphs. The CSS re-opens
// a clip it knows about, so `data-claude-perm-bleed` marks every element
// between the trigger and its text that clips — read from computed style, not
// guessed from a class name the next host build will rename.
//
// Neither attribute is in the DOM bus's observed set, so writing them cannot
// feed the observer that schedules the next scan.

const ATTR = "data-claude-perm";
const BLEED = "data-claude-perm-bleed";
const HTML_NS = "http://www.w3.org/1999/xhtml";
const SLOT = '[data-slot="conversation.input.permission"]';
const SETTINGS = '[data-shortcut-modal="settings"]';
const SETTINGS_ANCHOR = SETTINGS + ' :is(button[aria-haspopup],[role="combobox"])';

// Ordered: the first rule that matches wins, so the high-risk mode is never
// downgraded by a softer keyword that happens to sit inside the same label.
const RULES = [
  {
    level: "danger",
    ascii: [
      "danger full access",
      "full access",
      "full permission",
      "full permissions",
      "bypass permissions",
      "bypass",
      "unrestricted",
      "skip all confirmations",
      "accept all",
    ],
    cjk: [
      "完全权限",
      "全部权限",
      "最高权限",
      "跳过所有确认",
      "跳过确认",
      "无限制",
      "不限制",
    ],
  },
  {
    level: "warn",
    ascii: [
      "custom",
      "ask",
      "ask every time",
      "ask each time",
      "plan",
      "plan mode",
      "accept edits",
      "outside workspace",
      "partial access",
      "partial",
    ],
    cjk: [
      "自定义",
      "每次询问",
      "每次确认",
      "询问",
      "计划模式",
      "计划",
      "自动接受",
      "工作区外",
      "部分权限",
      "中等权限",
    ],
  },
  {
    level: "safe",
    ascii: ["read only", "view only", "workspace write", "restricted"],
    cjk: ["仅可查看", "仅查看", "只读", "工作区内修改", "受限模式"],
  },
];

const normalize = (text) =>
  String(text ?? "")
    .toLowerCase()
    .replace(/[\s\u00a0_-]+/g, " ")
    .trim();

/**
 * Classify a permission-mode label.
 *
 * ASCII keywords match whole tokens (so "ask" never fires inside "task" and
 * "plan" never inside "explain"); CJK keywords match as substrings, which is how
 * a label such as "访问模式：工作区内修改" still resolves.
 *
 * @param {string} text - trigger label, or its accessible name.
 * @returns {"safe"|"warn"|"danger"|null} null when the text is not a known mode.
 */
export function classifyPermissionLabel(text) {
  const raw = String(text ?? "");
  const padded = " " + normalize(raw) + " ";
  for (const rule of RULES) {
    for (const word of rule.ascii)
      if (padded.includes(" " + word + " ")) return rule.level;
    for (const word of rule.cjk) if (raw.includes(word)) return rule.level;
  }
  return null;
}

export default function initPermissionGlow(cseModule) {
  const { MUTATION_CHILD, MUTATION_CHAR } = cseModule;
  function installPermissionGlow({ env, domBus, cse }) {
    const doc = env.document;
    if (!doc?.querySelectorAll) return () => {};
    let disposed = false,
      frame = 0;
    // The clip is read, never assumed: an SVG root reports `overflow:hidden`
    // by default and must keep it, so only HTML elements that carry text are
    // considered, and only the chain between such a leaf and the trigger.
    const styleOf = env.getComputedStyle
      ? (node) => env.getComputedStyle(node)
      : (node) => globalThis.getComputedStyle?.(node);
    const isHtml = (node) =>
      !node.namespaceURI || node.namespaceURI === HTML_NS;
    const carriesText = (node) => {
      for (const child of node.childNodes ?? [])
        if (child.nodeType === 3 && String(child.nodeValue ?? "").trim())
          return true;
      return false;
    };
    const clips = (node) => {
      const style = styleOf(node);
      return (
        !!style &&
        (style.overflowX !== "visible" || style.overflowY !== "visible")
      );
    };
    const markBleed = (el) => {
      const leaves = [];
      if (carriesText(el)) leaves.push(el);
      for (const node of el.querySelectorAll?.("*") ?? [])
        if (isHtml(node) && carriesText(node)) leaves.push(node);
      // Read every style first: marking changes style, and a style read in the
      // middle of the writes would force a recalculation per element.
      const found = new Set();
      for (const leaf of leaves) {
        for (let node = leaf; node; node = node.parentElement) {
          if (isHtml(node) && clips(node)) found.add(node);
          if (node === el) break;
        }
      }
      for (const node of el.querySelectorAll?.(`[${BLEED}]`) ?? [])
        if (!found.has(node)) node.removeAttribute(BLEED);
      for (const node of found)
        if (!node.hasAttribute?.(BLEED)) node.setAttribute(BLEED, "");
    };
    const releaseBleed = (el) => {
      el.removeAttribute?.(BLEED);
      for (const node of el.querySelectorAll?.(`[${BLEED}]`) ?? [])
        node.removeAttribute(BLEED);
    };
    const stamp = (el, level) => {
      if (level) {
        if (el.getAttribute(ATTR) !== level) el.setAttribute(ATTR, level);
        markBleed(el);
      } else if (el.hasAttribute?.(ATTR)) {
        el.removeAttribute(ATTR);
        releaseBleed(el);
      }
    };
    const readLabel = (el) => {
      const label = el.querySelector?.('[class*="_triggerLabel"]');
      const text = (label?.textContent || el.textContent || "").trim();
      return text || el.getAttribute?.("aria-label") || "";
    };
    function scan() {
      frame = 0;
      if (disposed) return;
      // The composer selector is always a permission control: an unrecognised
      // label still gets the calm default treatment instead of no treatment.
      for (const el of doc.querySelectorAll(SLOT + " button"))
        stamp(el, classifyPermissionLabel(readLabel(el)) || "safe");
      // Elsewhere the label has to be a known mode before anything is written.
      for (const el of doc.querySelectorAll(SETTINGS_ANCHOR))
        stamp(el, classifyPermissionLabel(readLabel(el)));
    }
    function queue() {
      if (disposed || frame) return;
      frame = cse?.schedule?.(scan, "low") || 0;
      if (!frame) scan();
    }
    function relevant(record) {
      const el = domBus?.mutationElement?.(record) ?? record.target;
      if (el?.nodeType === 1) {
        if (el.closest?.(SLOT)) return true;
        if (el.closest?.("button[aria-haspopup],[role='combobox']")) return true;
      }
      if (record.type !== "childList") return false;
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (
          node.matches?.(SLOT) ||
          node.querySelector?.(SLOT) ||
          node.matches?.(SETTINGS) ||
          node.querySelector?.(SETTINGS) ||
          node.querySelector?.("button[aria-haspopup],[role='combobox']")
        )
          return true;
      }
      return false;
    }
    const unsubscribe =
      domBus?.subscribe?.(relevant, queue, MUTATION_CHILD | MUTATION_CHAR) ??
      (() => {});
    queue();
    return () => {
      disposed = true;
      unsubscribe();
      if (frame && cse?.cancel) cse.cancel(frame);
      frame = 0;
      // Switching the module off has to take the paint away too: every mark it
      // wrote is removed, so the CSS is left with nothing to answer.
      for (const el of doc.querySelectorAll(`[${ATTR}], [${BLEED}]`)) {
        el.removeAttribute?.(ATTR);
        el.removeAttribute?.(BLEED);
      }
    };
  }
  return installPermissionGlow;
}
