/**
 * Mount the fixed Windows titlebar brand mark directly onto `document.body` so
 * GPU transforms / containment on `_sidebarCol` during rail-slide transitions
 * never trap it inside the sidebar containing block.
 *
 * @param {Document} doc
 * @param {{ path: string, viewBox: string }} glyph
 * @returns {() => void}
 */
export function mountTitlebarMark(doc, { path, viewBox }) {
  const host = doc?.body;
  if (
    !host ||
    typeof doc.createElement !== "function" ||
    typeof doc.createElementNS !== "function"
  ) {
    return () => {};
  }
  const NS = "http://www.w3.org/2000/svg";
  const mark = doc.createElement("span");
  mark.className = "csb-titlebar-mark";
  mark.setAttribute("aria-hidden", "true");
  const svg = doc.createElementNS(NS, "svg");
  svg.setAttribute("width", "21");
  svg.setAttribute("height", "21");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.style.display = "block";
  svg.style.flex = "none";
  const shape = doc.createElementNS(NS, "path");
  shape.setAttribute("d", path);
  shape.setAttribute("fill", "currentColor");
  svg.appendChild(shape);
  mark.appendChild(svg);
  host.appendChild(mark);
  return () => {
    try {
      mark.remove?.();
    } catch {}
  };
}
