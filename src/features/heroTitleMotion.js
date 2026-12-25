// GSAP SplitText enhancement for the suite-owned hero headline.
//
// This is the ONE place where a real text-animation library is allowed to own
// DOM: the greeting span is replaced by the suite (greetings.js), never the
// streaming conversation text. SplitText takes temporary ownership of that
// span with its public contract: autoSplit re-measures on font load/resize,
// onSplit returns the tween so GSAP can clean it up on every re-split,
// mask:"lines" clips the one-line rise, and aria:"auto" keeps the complete
// sentence as the accessible name. It lives in the deferred chunk: the first
// paint keeps its small CSS entrance until this arrives, and falls back to it
// whenever the chunk is unavailable or the motion gate is closed.
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(SplitText);
// In a window-less test or a page with no hero headline, importing GSAP must not
// leave its requestAnimationFrame ticker awake forever. sleep() parks it; the
// first tween calls _wake() itself. In the app the same line avoids an idle
// looping ticker until the hero title is actually split.
gsap.ticker?.sleep?.();

export default function initHeroTitleMotion() {
  return function createHeroTitleMotion({ env, studio } = {}) {
    const doc = env?.document;
    // Usage-sandbox has a fake document with no defaultView; there is no page/rAF to animate.
    // Skip SplitText there so GSAP's ticker is never woken by a synthetic hero.
    const blocked = () =>
      !doc ||
      !doc.defaultView ||
      typeof doc.defaultView.requestAnimationFrame !== "function" ||
      Boolean(studio?.blocked?.("home"));
    const speed = () => {
      const value = Number(studio?.speed?.());
      return Number.isFinite(value) && value > 0 ? value : 1;
    };
    const ROOT_ATTR = "data-cs-title-motion";
    let target = null;
    let split = null;
    let splitText = "";
    const saved = new Map();
    let off = null;

    function stopLegacy() {
      if (!target) return;
      for (const node of [
        target.closest?.('[class*="_titleGroup"]'),
        target.closest?.('[class*="_headline"]'),
      ]) {
        if (!node || saved.has(node)) continue;
        saved.set(node, node.style.animation);
        node.style.animation = "none";
      }
    }
    function restoreLegacy() {
      for (const [node, value] of saved) node.style.animation = value;
      saved.clear();
    }
    function drop(revert = true) {
      if (split) {
        try {
          if (revert) split.revert();
          else split.kill();
        } catch {}
        split = null;
        splitText = "";
      }
      restoreLegacy();
      doc?.documentElement?.removeAttribute(ROOT_ATTR);
    }
    function sync(next) {
      if (next !== target) {
        if (split) drop();
        target = next || null;
      }
      if (!target || !target.isConnected || blocked()) {
        if (split) drop();
        return;
      }
      const text = target.textContent || "";
      if (!text.trim()) {
        if (split) drop();
        return;
      }
      if (split && splitText === text) return;
      // The host rewrote the text in place: the split nodes are already gone, so
      // reverting would put the OLD sentence back. Just drop the observer.
      if (split) drop(false);
      stopLegacy();
      try {
        split = SplitText.create(target, {
          type: "lines,words,chars",
          tag: "span",
          mask: "lines",
          aria: "auto",
          autoSplit: true,
          linesClass: "cs-title-line",
          wordsClass: "cs-title-word",
          charsClass: "cs-title-char",
          onSplit(self) {
            return gsap.fromTo(
              self.chars,
              { yPercent: 118, opacity: 0 },
              {
                yPercent: 0,
                opacity: 1,
                duration: 0.62 / speed(),
                stagger: 0.018 / speed(),
                ease: "power3.out",
                clearProps: "transform,opacity",
              },
            );
          },
        });
        splitText = text;
        doc.documentElement.setAttribute(ROOT_ATTR, "on");
      } catch {
        split = null;
        splitText = "";
        restoreLegacy();
      }
    }
    function revert(next) {
      if (split && target === next) drop();
    }
    try {
      off = studio?.subscribe?.(() => sync(target)) || null;
    } catch {}
    return {
      sync,
      revert,
      dispose() {
        if (split) drop();
        restoreLegacy();
        try { off?.(); } catch {}
        off = null;
        target = null;
      },
    };
  };
}
