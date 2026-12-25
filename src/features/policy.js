import { cssMillis } from "../engine/cssTime.js";
export default function initPolicy() {
  const U = "(prefers-reduced-motion: reduce)",
    Le = "(prefers-color-scheme: dark)";
  function createClaudeMotionPolicy({
    env: ie,
    media: ue,
    cssCompute: ye = null,
    spatial: B = null,
  }) {
    const J = new Set(),
      document = ie.document;
    const I = () => {
        for (const q of [...J]) q();
      },
      f = () => ye?.invalidate();
    let p = null,
      N = null;
    B
      ? (p = B.onSettle(I))
      : (ie.addEventListener("resize", I),
        document.addEventListener("visibilitychange", I),
        (N = ue.subscribe(U, I)));
    const X = ue.subscribe(Le, f);
    return {
      read() {
        if (ye)
          return {
            scale: ye.motionScale(),
          };
        const css = ie.getComputedStyle(document.documentElement),
          j = Number(css.getPropertyValue("--motion").trim() || "1");
        return {
          css,
          scale:
            ue.matches(U) || document.hidden || !Number.isFinite(j)
              ? 0
              : Math.max(0, Math.min(2, j)),
        };
      },
      surfaceTiming() {
        if (ye) return ye.surfaceTiming();
        const { css: q, scale: factor } = this.read(),
          G = (_, s) =>
            cssMillis(q.getPropertyValue("--claude-motion-" + _), s);
        return {
          factor,
          enter: G("dialog-enter", 360),
          exit: G("dialog-exit", 325),
          veil: G("veil", 240),
          popupEnter: G("popup-enter", 240),
          popupExit: G("popup-exit", 215),
          easeOut: q.getPropertyValue("--e-out").trim() || "ease-out",
          easeIn:
            q.getPropertyValue("--e-surface-return").trim() || "ease-in-out",
        };
      },
      pageTiming(q = 3200) {
        if (ye) return ye.pageTiming(q);
        const { css: j, scale } = this.read(),
          _ = (v, r) =>
            cssMillis(j.getPropertyValue("--claude-motion-" + v), r),
          s = j.getPropertyValue("--claude-page-exit-budget").trim(),
          h = Number(s),
          budget = s && Number.isFinite(h) ? Math.max(0, Math.min(q, h)) : q;
        return {
          scale,
          ease:
            j.getPropertyValue("--e-surface-return").trim() || "ease-in-out",
          exitEase: j.getPropertyValue("--e-page-exit").trim() || "ease-out",
          tabEnter: _("tab-enter", 270),
          tabExit: _("tab-exit", 240),
          pageEnter: _("page-enter", 310),
          pageExit: _("page-exit", 275),
          budget,
        };
      },
      onReset(q) {
        return (J.add(q), () => J.delete(q));
      },
      dispose() {
        (p
          ? p()
          : (ie.removeEventListener("resize", I),
            document.removeEventListener("visibilitychange", I),
            N?.()),
          X(),
          J.clear());
      },
    };
  }
  return {
    createClaudeMotionPolicy,
  };
}
