import { shapeAt } from "../engine/iconMorph.js";
import { createMorphTween } from "../engine/tween.js";

// InputBar.tsx, see NOTICE.md. Exported so a test can build a button the feature
// recognises without duplicating a 359-character path by hand.
const SEND_PATH_D =
  "M8.3125 0.980183C8.66767 1.0531 8.97902 1.20418 9.2627 1.43233C9.48724 1.61297 9.73029 1.85793 9.97949 2.10714L14.707 6.83468L13.293 8.24874L9 3.95577V15.0417H7V3.95577L2.70703 8.24874L1.29297 6.83468L6.02051 2.10714C6.26971 1.85793 6.51277 1.61297 6.7373 1.43233C6.97662 1.23986 7.28445 1.04402 7.6875 0.980183C7.8973 0.947006 8.1031 0.95516 8.3125 0.980183Z";

// Only composer buttons need SVG attribute records. Subscribing the global DOM
// bus to rx/ry or style would also catch every frame of the thinking indicator.
const primary = 'button[class*="_primary"]';
const owner = "[data-composer-card]";
const ghost = "[data-claude-ghost],[data-csu-closing]";
// Both known shapes occupy the same 16 px seat. A new host shape keeps
// its native SVG until its geometry and motion relationship are reviewed.
const modifiers = ["transform", "hidden", "style", "opacity", "mask", "clip-path",
  "filter", "stroke", "visibility", "display", "fill-opacity", "data-icon"];
const plain = ":not(" + modifiers.map(name => "[" + name + "]").join(",") + ")";
const svg = ':scope > svg[viewBox="0 0 16 16"][width="16"][height="16"]:only-child' + plain;
const shape = ':only-child:empty[fill="currentColor"]' + plain;
const stop = svg + ' > rect[x="3"][y="3"][width="10"][height="10"][rx="3"]:not([ry])' + shape;
// InputBar.tsx, see NOTICE.md. Compare once per SVG mutation, never per frame.
const send = svg + ' > path[d="' + SEND_PATH_D + '"]' + shape;
const geometry = [...modifiers,"viewBox","x","y","width","height","rx","ry","d","aria-label","aria-busy","fill","class"];
export function bindPrimaryIcons(env, bus, scope, childMask, cse = null) {
  const buttons = new Set();
  const tween = createMorphTween({ env, cse });
  function validate(el) {
    const valid =
      el.isConnected &&
      el.matches(primary) &&
      el.closest(owner) &&
      !el.closest(ghost);
    const label = (el.getAttribute("aria-label") || "").trim();
    const stoppingLabel =
      /^(stop(\s+generating)?|停止(生成)?|中止|中断|cancel|arr[êe]ter|abbrechen|detener|停止する|중지)$/i.test(
        label,
      );
    const hasStop =
      valid &&
      el.getAttribute("aria-busy") === "false" &&
      !!el.querySelector(stop) &&
      (!label || stoppingLabel);
    const hasSend =
      valid && !stoppingLabel && !hasStop && !!el.querySelector(send);
    const was = el.hasAttribute("data-cs-send") ? 0 : el.hasAttribute("data-cs-stop") ? 1 : -1;
    el.toggleAttribute("data-cs-send", hasSend);
    el.toggleAttribute("data-cs-stop", hasStop);
    const now = hasSend ? 0 : hasStop ? 1 : -1;
    if (now < 0) cancelMorph(el);
    else if (was !== now) morph(el, was < 0 ? now : was, now, was >= 0);
  }

  // The glyph is one SVG path clipped out of a solid seat: the two states share a
  // seat, so the change is a genuine outline interpolation, not a cross-fade.
  const shapeOf = (t) => `path("${shapeAt(t)}")`;

  function prefersReduced() {
    try {
      return !!env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    } catch {
      return false;
    }
  }

  function morph(el, fallbackFrom, toT, animate) {
    // The committed state is only the fallback: a reverse continues from the
    // outline already on screen, which the tween reads for itself.
    tween.to(
      el,
      (t) => {
        try {
          el.style.setProperty("--cs-icon-shape", shapeOf(t));
        } catch {}
      },
      fallbackFrom,
      toT,
      { animate, reduced: prefersReduced() },
    );
  }

  function cancelMorph(el) {
    tween.cancel(el);
  }

  function clear(el) {
    el.removeAttribute("data-cs-stop");
    el.removeAttribute("data-cs-send");
    cancelMorph(el);
    try {
      el.style.removeProperty("--cs-icon-shape");
    } catch {}
  }
  if (!env.MutationObserver) return;
  const cards = new Set();
  const observer = new env.MutationObserver(records => {
    const dirty = new Set();
    for (const r of records) {
      const target = r.target;
      if (r.attributeName === "class" && target.localName === "button" &&
          buttons.has(target) !== target.matches(primary)) {
        reconcile();
        return;
      }
      const button = target.closest(primary);
      if (buttons.has(button)) dirty.add(button);
    }
    for (const button of dirty) validate(button);
  });
  // Observe class promotion locally. Keep style and SVG records confined to
  // primary buttons so typing and effort-slider frames do not reach this path.
  function reconcile() {
    const next = new Set();
    for (const card of cards) {
      if (!card.isConnected || !card.matches(owner) || card.closest(ghost)) {
        cards.delete(card);
        continue;
      }
      for (const button of card.querySelectorAll(primary)) next.add(button);
    }
    for (const button of buttons) if (!next.has(button)) clear(button);
    observer.disconnect();
    buttons.clear();
    for (const card of cards)
      observer.observe(card, {subtree:true, attributeFilter:["class"]});
    for (const button of next) {
      buttons.add(button);
      observer.observe(button, {childList:true, subtree:true, attributeFilter:geometry});
      validate(button);
    }
  }
  function discover(r) {
    if (r.type === "attributes")
      return (
        r.attributeName === "data-composer-card" ||
        r.attributeName === "data-claude-ghost" ||
        r.attributeName === "data-csu-closing"
      );
    if (r.type !== "childList") return false;
    if (r.removedNodes.length)
      for (const card of cards) if (!card.isConnected) return true;
    if (bus.recordClosest(r, "[data-chat-flow-kind],[data-composer-input]")) return false;
    const inside = bus.recordClosest(r, owner);
    const match = inside ? primary + "," + owner : owner;
    const has = node => node.nodeType === 1 &&
      (node.matches(match) || (node.firstElementChild && node.querySelector(match)));
    return Array.prototype.some.call(r.addedNodes,has) ||
      (inside && Array.prototype.some.call(r.removedNodes,has));
  }
  for (const card of env.document.querySelectorAll(owner)) cards.add(card);
  reconcile();
  scope.own(bus.subscribe(discover, records => {
    for (const record of records) {
      if (record.type === "attributes") cards.add(record.target);
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(owner)) cards.add(node);
        if (node.firstElementChild)
          for (const card of node.querySelectorAll(owner)) cards.add(card);
      }
    }
    reconcile();
  }, childMask));
  scope.own(() => {
    observer.disconnect();
    tween.dispose();
    for (const button of buttons) clear(button);
    buttons.clear();
    cards.clear();
  });
}
