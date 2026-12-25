export const EXTRA_PANEL_ATTRS = Object.freeze([
  "data-connector-page",
  "data-custom-server-page",
  "data-market-detail",
  "data-approval-key",
  "data-question-key",
  "data-plan-review-key",
  "data-action-card",
  "data-guide-page",
  "data-desktop-onboarding",
]);
export const EXTRA_PANEL_SELECTORS = EXTRA_PANEL_ATTRS.map((attr) => `[${attr}]`).join(",");

// The optional rule groups stay at their original cascade positions. Missing
// CSSOM or unfamiliar theme builds retain all rules. No extra observer.
export function bindSurfaceSheets(style, doc, bus, mutation) {
  const rules = style.sheet?.cssRules;
  if (!rules?.length) return () => {};
  const groups = [];
  function add(rule, attribute, selector) {
    if (
      (rule?.media?.mediaText !== "all" && rule?.media?.mediaText !== "not all") ||
      !rule.cssRules?.[0]?.selectorText?.includes(attribute)
    )
      return;
    groups.push({ rule, attribute, selector, owner: null });
  }
  // Check the panel-surface anchor BEFORE data-shortcut-modal: panels-chrome.css
  // lists [data-shortcut-modal="settings"] inside its :where(...) panel selector,
  // so testing data-shortcut-modal first misclassified the entire panel sheet as
  // settings-only and left it disabled on plugins, tasks, files, and dialogs.
  for (let index = 0; index < rules.length; index++) {
    const mediaText = rules[index].media?.mediaText;
    const firstSel = rules[index].cssRules?.[0]?.selectorText;
    if (mediaText !== "all" && mediaText !== "not all") continue;
    if (firstSel?.includes("data-claude-panel-surface")) {
      add(
        rules[index],
        "data-claude-panel-surface",
        `[data-claude-panel-surface],[data-plugin-panel],[data-testid="task-manager-page"],[data-global-panel],[data-claude-global-panel],[data-rightbar-col]:not([data-rightbar-collapsed] *),[data-files-page],${EXTRA_PANEL_SELECTORS},[data-shortcut-modal="settings"],[role="dialog"]`,
      );
    } else if (firstSel?.includes("data-shortcut-modal")) {
      add(rules[index], "data-shortcut-modal", '[data-shortcut-modal="settings"]');
    } else if (firstSel?.includes("data-claude-composer-menu")) {
      add(rules[index], "data-claude-composer-menu", "[data-claude-composer-menu]");
    }
  }
  if (!groups.length) return () => {};
  // Index candidates during the existing bus pass. Re-query only after
  // losing an owner or when a collapsed ancestor exposes an existing panel.
  const pending = new Map();
  function sync(records) {
    const initial = !records?.length;
    for (const group of groups) {
      if (!initial && !pending.has(group)) continue;
      const next = pending.get(group);
      pending.delete(group);
      if (group.owner?.isConnected && group.owner.matches(group.selector)) continue;
      group.owner = next?.isConnected && next.matches(group.selector)
        ? next : doc.querySelector(group.selector);
      const mode = group.owner ? "all" : "not all";
      if (group.rule.media.mediaText !== mode) group.rule.media.mediaText = mode;
    }
  }
  const panelAttrs = new Set([
    "data-plugin-panel", "data-testid", "data-global-panel", "data-claude-global-panel",
    "data-rightbar-col", "data-rightbar-collapsed", "data-files-page",
    ...EXTRA_PANEL_ATTRS,
    "data-shortcut-modal", "role",
  ]);
  const selector = groups.map(g => g.selector).join(",");
  function relevant(record) {
    let changed = false;
    if (record.type === "attributes") {
      const attr = record.attributeName;
      if (!panelAttrs.has(attr) && !groups.some(g=>g.attribute === attr)) return false;
      for (const g of groups) {
        if (g.attribute !== attr && g.attribute !== "data-claude-panel-surface") continue;
        if (record.target === g.owner || attr === "data-rightbar-collapsed" ||
            (!g.owner && record.target.matches?.(g.selector))) {
          pending.set(g,record.target);
          changed = true;
        }
      }
    } else {
      if (record.removedNodes.length) {
        for (const g of groups) {
          if (g.owner && !g.owner.isConnected && !pending.has(g)) {
            pending.set(g,null);
            changed = true;
          }
        }
      }
      if (
        record.addedNodes.length &&
        groups.some(g => !g.owner || pending.has(g)) &&
        !bus.recordClosest(record,"[data-chat-flow],[data-composer-input]")
      ) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          // One combined lookup on the common negative path.
          if (!node.matches(selector) && !(node.firstElementChild && node.querySelector(selector))) continue;
          for (const g of groups) {
            if (g.owner && !pending.has(g)) continue;
            const candidate = node.matches(g.selector) ? node :
              node.firstElementChild && node.querySelector(g.selector);
            if (candidate) {
              pending.set(g,candidate);
              changed = true;
            }
          }
        }
      }
    }
    return changed;
  }
  sync();
  const release = bus.subscribe(relevant,sync,mutation.MUTATION_ATTR | mutation.MUTATION_CHILD);
  return () => {
    pending.clear();
    for (const g of groups) g.owner = null;
    release();
  };
}
