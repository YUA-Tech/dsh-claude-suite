export default function initCompositor() {
  const U = new Set(["page-enter", "page-exit", "menu-pane"]),
    Le = /^(?:none|blur\(\d+(?:\.\d+)?px\))$/;
  function compositorFrames(ie, ue, ye) {
    if (!ye || !U.has(ue) || !Array.isArray(ie) || !ie.length) return ie;
    let B = !1;
    for (let index = 0; index < ie.length; index++) {
      const m = ie[index];
      if (!m || typeof m.filter != "string" || !Le.test(m.filter)) return ie;
      m.filter !== "none" && (B = !0);
    }
    return B
      ? ie.map((J) => ({
          ...J,
          filter: "none",
        }))
      : ie;
  }
  return {
    compositorFrames,
  };
}
