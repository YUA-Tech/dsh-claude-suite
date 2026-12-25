// Reverse document order, including nested rows. Bound the JS walk on large
// code blocks and unusual host layouts, then let the native selector finish.
export function paneTail(pane, rows, boundary) {
  let last = null, user = null;
  function accept(node) {
    const isUser = node.getAttribute("data-chat-flow-kind") === "user";
    if ((isUser ? user : last) || node.closest(boundary) !== pane) return false;
    if (isUser) user = node;
    else last = node;
    return last && user;
  }
  let cursor = pane.lastElementChild;
  let remaining = 128;
  while (cursor && cursor !== pane && remaining > 0) {
    // Highlight spans inside a preformatted block are never host rows.
    while (cursor.localName !== "pre" && cursor.lastElementChild && remaining > 0) {
      cursor = cursor.lastElementChild;
      remaining--;
    }
    while (cursor && cursor !== pane && remaining-- > 0) {
      if (cursor.matches(rows) && accept(cursor)) return {last,user};
      if (cursor.previousElementSibling) {
        cursor = cursor.previousElementSibling;
        break;
      }
      cursor = cursor.parentElement;
    }
  }
  if (remaining <= 0 || !("lastElementChild" in pane)) {
    const matches = pane.querySelectorAll(rows);
    for (let i = matches.length - 1; i >= 0; i--) if (accept(matches[i])) break;
  }
  return {last,user};
}
