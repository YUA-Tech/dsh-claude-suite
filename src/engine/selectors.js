export default function initSelectors(commonModule) {
  const { lastOf } = commonModule,
    ENTER_ATTR = "data-claude-enter",
    GHOST_ATTR = "data-claude-ghost",
    VIEW_ATTR = "data-claude-view",
    FLOW_KIND = "data-chat-flow-kind",
    SURFACE_ATTR = "data-claude-surface",
    TAIL_ATTR = "data-claude-tail",
    GHOST_SELECTOR = "[data-claude-ghost], [data-csu-closing]",
    CHAT_FLOW_SELECTOR = "[data-chat-flow-kind]",
    OWN_MUTATION_SELECTOR =
      "[data-claude-ghost], .csb-usage, .csu-chips, .csb-theme-toggle-seat, .cs-stream-follow",
    HOME_STRUCTURE =
      '[class*="titleGroup"], [data-composer-placeholder], [class*="_composerHero"]',
    HERO_SELECTOR = '[class*="_composerHero"]',
    RESPONSE_SELECTOR =
      '[data-chat-flow-kind="assistant-step"][data-chat-group-part="response"]',
    MODEL_PICKER = '[id$="-menu"][style*="--dsh-model-anchor"]',
    OVERLAY_SELECTOR =
      '[data-shortcut-modal="settings"], [role="dialog"]:is([aria-modal="true"], [class*="_panel"]), [data-context-menu], [data-trigger-menu], .csb-view-options, [class*="_viewOptionsMenu"], [role="menu"], [role="listbox"][data-anchor-side], [data-claude-sidebar-preview], [data-claude-sidebar-info], ' +
      MODEL_PICKER,
    hiddenSelector = '[hidden], [aria-hidden="true"]',
    excludedTags = "iframe, video, audio, object, embed, script, [data-claude-ghost]",
    focusSelector = "[id], [autofocus], [name], [form], [for]",
    focusAttributes = ["id", "autofocus", "name", "form", "for"],
    navigationKeys = new Set(["ArrowLeft", "ArrowRight", "Home", "End"]),
    svgNamespace = "http://www.w3.org/2000/svg";
  function isElement(node) {
    return !!node && node.nodeType === 1;
  }
  function nodesMatchSelector(nodes, selector) {
    for (let index = 0; index < nodes.length; index++) {
      const o = nodes[index];
      if (
        o.nodeType === 1 &&
        (o.matches(selector) || (o.childElementCount && o.querySelector(selector)))
      )
        return !0;
    }
    return !1;
  }
  function createSvgEl(doc, attributes, children = []) {
    const buildElement = (y, x, L) => {
      const svgElement = doc.createElementNS(svgNamespace, y);
      if (x)
        for (const [c, d] of Object.entries(x))
          d != null && svgElement.setAttribute(c, String(d));
      if (L)
        for (let index = 0; index < L.length; index++) {
          const [d, A, R] = L[index];
          svgElement.appendChild(buildElement(d, A, R));
        }
      return svgElement;
    };
    return buildElement("svg", attributes, children);
  }
  function isComposing(event) {
    return !!(
      event?.nativeEvent?.isComposing ||
      event?.isComposing ||
      event?.keyCode === 229 ||
      event?.nativeEvent?.keyCode === 229
    );
  }
  function liveUiElement(element) {
    return !!element && !element.closest(GHOST_SELECTOR);
  }
  function liveUiFirst(root, selector) {
    if (!root?.querySelectorAll) return null;
    for (const t of root.querySelectorAll(selector))
      if (liveUiElement(t) && !t.closest(hiddenSelector) && t.getClientRects().length)
        return t;
    return null;
  }
  function overlaysInside(root) {
    if (!isElement(root) || root.closest(`[${GHOST_ATTR}]`)) return [];
    if (root.matches(OVERLAY_SELECTOR)) return [root];
    if (!root.childElementCount) return [];
    const u = [];
    for (const t of root.querySelectorAll(OVERLAY_SELECTOR))
      liveUiElement(t) && u.push(t);
    return u;
  }
  function sanitizeCloneTree(clone) {
    for (const u of clone.querySelectorAll(excludedTags)) u.remove();
    for (const u of focusAttributes) clone.removeAttribute(u);
    for (const u of clone.querySelectorAll(focusSelector))
      for (const t of focusAttributes) u.removeAttribute(t);
  }
  function navigateHorizontalTabs(event) {
    if (
      event.defaultPrevented ||
      isComposing(event) ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !navigationKeys.has(event.key)
    )
      return;
    const currentTarget = event.currentTarget,
      t = Array.from(currentTarget.querySelectorAll('button[role="tab"]:not(:disabled)')),
      o = t.indexOf(event.target.closest?.('button[role="tab"]'));
    if (o < 0 || !t.length) return;
    const y = getComputedStyle(currentTarget).direction === "rtl",
      x = (event.key === "ArrowRight") !== y,
      L =
        event.key === "Home"
          ? t[0]
          : event.key === "End"
            ? lastOf(t)
            : t[(o + (x ? 1 : -1) + t.length) % t.length];
    (event.preventDefault(),
      L.focus({
        preventScroll: !0,
      }),
      L.click());
  }
  return {
    isElement,
    nodesMatchSelector,
    createSvgEl,
    isComposing,
    liveUiElement,
    liveUiFirst,
    overlaysInside,
    sanitizeCloneTree,
    navigateHorizontalTabs,
    ENTER_ATTR,
    GHOST_ATTR,
    VIEW_ATTR,
    FLOW_KIND,
    SURFACE_ATTR,
    TAIL_ATTR,
    GHOST_SELECTOR,
    CHAT_FLOW_SELECTOR,
    OWN_MUTATION_SELECTOR,
    HOME_STRUCTURE,
    HERO_SELECTOR,
    RESPONSE_SELECTOR,
    MODEL_PICKER,
    OVERLAY_SELECTOR,
  };
}
