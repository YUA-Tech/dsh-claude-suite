export default function initBlockers(selectorsModule) {
  const { liveUiElement } = selectorsModule,
    Le = "[data-composer-card], .csu-chips",
    me =
      '[role="dialog"][aria-modal="true"], dialog[aria-modal="true"], [data-shortcut-modal]',
    ie = "[data-sidebar-drawer]",
    ue = "[data-rightbar-col]",
    USAGE_BLOCKER_CANDIDATES = [
      Le,
      ie,
      ue,
      "[aria-modal]",
      "dialog",
      "[data-shortcut-modal]",
    ].join(", "),
    USAGE_BLOCKER_MARKERS = new Set([
      "data-composer-card",
      "data-sidebar-drawer",
      "data-rightbar-col",
      "aria-modal",
      "data-shortcut-modal",
    ]),
    USAGE_LAYOUT_ATTRIBUTES = [
      "style",
      "role",
      "open",
      "hidden",
      "inert",
      "aria-hidden",
      "data-sidebar-collapsed",
      "data-rightbar-collapsed",
      "data-claude-ghost",
      "data-csu-closing",
      "data-fullscreen",
      "data-windows-titlebar",
      "data-conversation-scroll",
    ],
    m = 10,
    D = 8,
    te = 114,
    // An established layout keeps its size through this much jitter, so a
    // composer growing a line or a 1px reflow cannot flip modes or shut the popup.
    HOLD = 12,
    SCROLL_HIDE = 8,
    SCROLL_SHOW = 2,
    I = Object.freeze({
      mode: "hidden",
    });
  function V(_, s, h, a, v) {
    let bottom = _.bottom;
    for (const z of s)
      z.right + D <= h ||
        z.left - D >= h + v ||
        z.bottom + D <= a ||
        (bottom = Math.min(bottom, z.top - D));
    return Math.max(0, Math.floor(bottom - a));
  }
  function f(_, s, h, a, v) {
    let right = _.right;
    for (const z of s)
      z.bottom + D <= a ||
        z.top - D >= a + v ||
        z.right + D <= h ||
        (right = Math.min(right, z.left - D));
    return Math.max(0, Math.floor(right - h));
  }
  function planUsageLayout({
    bounds: _,
    headline: s,
    content: h = [],
    overlays: a = [],
    scrolled: v,
    modal: r,
    expanded: z,
    previous: prev = null,
  }) {
    const Y = Math.floor(_.right - _.left),
      H = Math.floor(_.bottom - _.top);
    if (v || r || Y < 132 || H < 36) return I;
    const K = Y >= 1150 ? 24 : Y >= 850 ? 12 : 0,
      b = Math.ceil(_.left + K),
      u = Math.ceil(_.top),
      t = [s, ...h, ...a],
      o = (Z, fe, T0) => {
        const T = prev?.mode === Z ? T0 - HOLD : T0;
        const xe = Math.min(b, Math.floor(_.right - fe));
        if (xe < _.left) return null;
        const Te = V(_, t, xe, u, fe);
        return Te < T
          ? null
          : {
              mode: Z,
              x: xe,
              y: u,
              width: fe,
              maxHeight: Te,
              beside: xe + fe + D <= s.left,
            };
      },
      y = o("full", 304, 278) || o("compact", 236, 194);
    if (y) return y;
    const x = [...h, ...a],
      popupNeed = prev?.mode === "mini" && prev.expanded ? te - HOLD : te,
      L = Math.ceil(_.left),
      width = Math.min(204, f(_, x, L, u, 34));
    if (width < 132) return I;
    const c = Math.min(304, f(_, x, L, u, popupNeed)),
      d = c >= 132 ? V(_, x, L, u, c) : 0,
      canExpand = d >= popupNeed;
    if (z && canExpand)
      return {
        mode: "mini",
        x: L,
        y: u,
        width: c,
        maxHeight: d,
        expanded: !0,
        canExpand,
      };
    const maxHeight = V(_, x, L, u, width);
    return {
      mode: "mini",
      x: L,
      y: u,
      width,
      maxHeight,
      canExpand,
    };
  }
  function scanUsageLayout(_) {
    const blockers = Array.from(_.querySelectorAll(USAGE_BLOCKER_CANDIDATES));
    return {
      nav: _.querySelector("nav.csb"),
      blockers,
      chips: new Set(blockers.filter((h) => h.classList.contains("csu-chips"))),
      hasDrawer: blockers.some((h) => h.matches(ie)),
    };
  }
  function usageLayoutAncestors(_) {
    const s = new Set();
    for (const h of _)
      for (let a = h; a && !s.has(a); a = a.parentElement) s.add(a);
    return s;
  }
  function usageClassChange(_, s, h) {
    return (_.localName === "nav" && _.matches("nav.csb") !== (h?.nav === _)) ||
      (_.getAttribute("class")?.includes("csu-chips") &&
        _.classList.contains("csu-chips") &&
        !h?.blockers.includes(_)) ||
      (s && h?.blockers.includes(_) && !_.matches(USAGE_BLOCKER_CANDIDATES))
      ? "topology"
      : s
        ? "geometry"
        : null;
  }
  function readUsageLayoutState(_, s, h, a, wasScrolled = false) {
    const visualViewport = _.visualViewport,
      r = visualViewport?.offsetLeft ?? 0,
      z = visualViewport?.offsetTop ?? 0,
      Y = r + (visualViewport?.width ?? _.innerWidth),
      H = z + (visualViewport?.height ?? _.innerHeight),
      K =
        s.closest("[data-conversation-scroll]") ||
        s.closest('[class*="_centerCol"]'),
      b = !a.hasDrawer && a.nav?.matches("nav.csb") ? a.nav : null,
      u = (K?.scrollTop ?? 0) > (wasScrolled ? SCROLL_SHOW : SCROLL_HIDE),
      t = {
        viewport: {
          left: r,
          top: z,
          right: Y,
          bottom: H,
        },
        headline: s,
        pane: K,
        nav: b,
        chromeTop: h,
        scrolled: u,
        sources: a,
        modals: [],
        content: [],
        overlays: [],
      };
    if (u) return t;
    for (const o of a.blockers) {
      if (
        !liveUiElement(o) ||
        o.closest('[hidden], [inert], [aria-hidden="true"]')
      )
        continue;
      const y = o.matches(ie),
        x = o.matches(ue);
      if (
        (y && o.closest("[data-sidebar-collapsed]")) ||
        (x && o.closest("[data-rightbar-collapsed]"))
      )
        continue;
      const L =
          o.localName === "dialog" &&
          o.open &&
          _.CSS?.supports?.("selector(:modal)") &&
          o.matches(":modal"),
        l = o.matches(me) || L,
        c = o.matches(Le);
      if (!l && !y && !x && !c) continue;
      const d = _.getComputedStyle?.(o).visibility;
      d === "hidden" ||
        d === "collapse" ||
        (l
          ? t.modals.push(o)
          : y || x
            ? t.overlays.push(o)
            : t.content.push(o));
    }
    return t;
  }
  function measureUsageLayout(_, s, h, previous = null) {
    const {
      viewport,
      pane,
      scrolled,
      nav: z,
      headline,
      chromeTop,
      sources,
    } = _;
    if (scrolled)
      return {
        pane,
        sources,
        scrolled,
        ...I,
      };
    const b = s(headline),
      u = pane ? s(pane) : viewport,
      t = z ? s(z) : null,
      o = t?.width > 0 && t.right <= b.left ? t.right : viewport.left,
      dockEdge = Math.max(viewport.left, u.left, o),
      y = {
        left: Math.ceil(dockEdge + m),
        right: Math.floor(Math.min(viewport.right, u.right) - m),
        top: Math.ceil(Math.max(viewport.top, u.top, chromeTop) + m),
        bottom: Math.floor(Math.min(viewport.bottom, u.bottom) - m),
      },
      x = (d) => {
        const A = s(d);
        return A.width > 0 && A.height > 0 ? A : null;
      },
      L = _.modals.some(x),
      l = _.content.map(x).filter(Boolean),
      c = _.overlays.map(x).filter(Boolean);
    return {
      pane,
      sources,
      scrolled,
      dockEdge,
      ...planUsageLayout({
        bounds: y,
        headline: b,
        content: l,
        overlays: c,
        modal: L,
        expanded: h,
        previous,
      }),
    };
  }
  return {
    planUsageLayout,
    scanUsageLayout,
    usageLayoutAncestors,
    usageClassChange,
    readUsageLayoutState,
    measureUsageLayout,
    USAGE_BLOCKER_CANDIDATES,
    USAGE_BLOCKER_MARKERS,
    USAGE_LAYOUT_ATTRIBUTES,
    USAGE_SCROLL_SHOW: SCROLL_SHOW,
    USAGE_SCROLL_HIDE: SCROLL_HIDE,
  };
}
