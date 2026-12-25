export function createExitRef(env, cse, onChange) {
  let current = null,
    ghost = null;
  const removeGhost = () => {
    (ghost?.remove(), (ghost = null));
  };
  return (element) => {
    onChange?.(element);
    if (element) {
      removeGhost();
      current = element;
      return;
    }
    const source = current;
    current = null;
    const doc = env.document;
    if (
      !source?.isConnected ||
      !source.animate ||
      doc.visibilityState !== "visible"
    )
      return;
    const container = source.closest("nav.csb") || source.parentElement,
      scale = parseFloat(
        env.getComputedStyle(source).getPropertyValue("--motion") || "1",
      );
    if (
      !container ||
      !(scale > 0) ||
      env.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      doc.documentElement.getAttribute("data-claude-cse-motion-policy") ===
        "quiet"
    )
      return;
    const rect = source.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    removeGhost();
    if (!Number.isFinite(scale) || !cse.legacyCloneSafe([source])) return;
    const clone = source.cloneNode(true);
    for (const child of [clone, ...clone.querySelectorAll("[id],[role]")])
      (child.removeAttribute("id"), child.removeAttribute("role"));
    ((clone.inert = true),
      clone.setAttribute("aria-hidden", "true"),
      clone.setAttribute("data-claude-ghost", "sidebar-exit"),
      Object.assign(clone.style, {
        position: "fixed",
        left: rect.left + "px",
        top: rect.top + "px",
        right: "auto",
        bottom: "auto",
        width: rect.width + "px",
        height: rect.height + "px",
        boxSizing: "border-box",
        margin: "0",
        overflow: "hidden",
        contain: "layout paint",
        willChange: "translate, scale, opacity",
        backfaceVisibility: "hidden",
        pointerEvents: "none",
        animation: "none",
        zIndex: "60",
      }),
      container.appendChild(clone),
      (ghost = clone));
    const placed = clone.getBoundingClientRect();
    ((clone.style.left = 2 * rect.left - placed.left + "px"),
      (clone.style.top = 2 * rect.top - placed.top + "px"));
    const finish = () => {
      (clone.remove(), ghost === clone && (ghost = null));
    };
    try {
      clone
        .animate(
          [
            {
              opacity: 1,
              translate: "0 0",
              scale: "1",
            },
            {
              opacity: 0,
              translate: "0 4px",
              scale: "0.97",
            },
          ],
          {
            duration: 155 * scale,
            easing: "cubic-bezier(.32,0,.67,0)",
            fill: "forwards",
          },
        )
        .finished.then(finish, finish);
    } catch {
      finish();
    }
  };
}
