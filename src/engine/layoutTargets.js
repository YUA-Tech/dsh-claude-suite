// Allocate the existing ResizeObserver budget once per discovery pass.
// Roots first, then one control per pane per round. Preserve retained snapshots.
export function layoutTargets(
  doc,
  studio,
  { card, region, control, skip },
  limit = 40,
) {
  const selected = new Map();
  const cards = [];
  function add(el, kind) {
    if (selected.size === limit || selected.has(el) || el.closest(skip))
      return false;
    selected.set(el, kind);
    return true;
  }
  if (!studio.disabled("composer"))
    for (const root of doc.querySelectorAll(card)) {
      if (add(root, "composer")) cards.push(root);
      if (selected.size === limit) return selected;
    }
  if (!studio.disabled("layout"))
    for (const el of doc.querySelectorAll(region)) {
      if (
        studio.disabled("sidebar") &&
        el.matches('nav.csb,[data-sidebar-drawer],[data-cs-rail-column="sidebar"],[class*="_sidebarCol"]')
      )
        continue;
      add(el, "layout");
      if (selected.size === limit) return selected;
    }
  const groups = cards.map((root) => root.querySelectorAll(control));
  for (
    let index = 0;
    selected.size < limit && groups.some((group) => index < group.length);
    index++
  )
    for (const group of groups) if (group[index]) add(group[index], "composer");
  return selected;
}
