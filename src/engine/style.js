const NON_GEOMETRIC_ATTRS = new Set([
  "data-sw-preview",
  "data-claude-tail",
  "data-claude-scroll-follow",
  "data-claude-stream-phase",
  "data-claude-stream-reveal",
  "data-claude-stream-state",
  "data-cs-has-thinking",
  "data-cs-native-thinking",
  "data-cs-has-clock",
  "data-cs-has-star",
  "data-cs-session-thinking",
  "data-cs-send",
  "data-cs-stop",
  "data-cs-rail-managed",
  "data-cs-rail-slide",
  "data-cs-corner-state",
  "data-claude-soft",
  "data-claude-soft-focus",
]);
function isGeometricAttr(name) {
  return !NON_GEOMETRIC_ATTRS.has(name);
}

export default function initStyle() {
  function createStyleCore(enabled, invalidate = null) {
    let writes = 0,
      skipped = 0;
    function attribute(el, name, value) {
      const serialized = String(value);
      return enabled() && el.getAttribute(name) === serialized
        ? (skipped++, !1)
        : (el.setAttribute(name, serialized),
          writes++,
          invalidate && isGeometricAttr(name) && invalidate(),
          !0);
    }
    function removeAttribute(el, name) {
      return enabled() &&
        typeof el.hasAttribute == "function" &&
        !el.hasAttribute(name)
        ? (skipped++, !1)
        : (el.removeAttribute(name),
          writes++,
          invalidate && isGeometricAttr(name) && invalidate(),
          !0);
    }
    function toggleAttribute(el, name, flag) {
      const present = !!flag;
      return enabled() &&
        typeof el.hasAttribute == "function" &&
        el.hasAttribute(name) === present
        ? (skipped++, !1)
        : (present ? el.setAttribute(name, "") : el.removeAttribute(name),
          writes++,
          invalidate && isGeometricAttr(name) && invalidate(),
          !0);
    }
    function property(el, name, value, priority = "") {
      const serialized = String(value);
      return enabled() &&
        el.style.getPropertyValue(name) === serialized &&
        el.style.getPropertyPriority(name) === priority
        ? (skipped++, !1)
        : (el.style.setProperty(name, serialized, priority),
          writes++,
          invalidate && name !== "--sw-x" && name !== "--sw-p" && invalidate(),
          !0);
    }
    function reset() {
      ((writes = 0), (skipped = 0));
    }
    function snapshot() {
      return {
        writes: writes,
        skipped: skipped,
      };
    }
    return {
      attribute,
      removeAttribute,
      toggleAttribute,
      property,
      reset,
      snapshot,
    };
  }
  return {
    createStyleCore,
  };
}
