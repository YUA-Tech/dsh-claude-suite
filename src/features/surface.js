export default function initSurface(
  studio,
  poseModule,
  cseModule,
  selectorsModule,
  spatialModule,
  sidebarMenuOpeners,
) {
  const { MUTATION_ATTR } = cseModule,
    {
      REST_POSE,
      projectRectPose,
      rectCenterX,
      rectCenterY,
      transformPoseVelocity,
      visualRectFromPose,
    } = spatialModule,
    {
      GHOST_ATTR,
      MODEL_PICKER,
      OVERLAY_SELECTOR,
      SURFACE_ATTR,
      isElement,
      sanitizeCloneTree,
    } = selectorsModule,
    { samplePoseTrack } = poseModule,
    p = 'nav.csb .csb-settings button[aria-haspopup="menu"]',
    N = "(forced-colors: active)",
    X = Object.freeze({
      opacity: 1,
      scale: 1,
      x: 0,
      y: 0,
    }),
    q = new Set(["left", "right", "top", "bottom"]),
    j = ["left", "top", "width", "height"],
    G = rectCenterX,
    _ = rectCenterY,
    s = (b, u, t) => b + (u - b) * t,
    h = (b, u = 16) => Math.max(-u, Math.min(u, b)),
    a = (b) => (b ? (b.effect?.getComputedTiming().progress ?? 0) : 1),
    v = (b) => ({
      transform: `translate3d(${b.x}px,${b.y}px,0) scale(${b.sx},${b.sy})`,
      opacity: b.opacity,
    }),
    r = visualRectFromPose,
    z = projectRectPose,
    Y = ({ opacity: b, scale: u, x: t = 0, y: o = 0 }) => ({
      ...(b == null ? {} : {opacity:b}),
      translate: `${t.toFixed(2)}px ${o.toFixed(2)}px`,
      scale: `${u.toFixed(4)}`,
    }),
    H = (b, u) =>
      b.poses.map((t, o) => ({
        ...u(t),
        offset: b.offsets[o],
      }));
  function createClaudeSurfaceMotion(
    b,
    { env: u, cse: t, domBus: o, media: y, spatial: x = null },
  ) {
    const document = u.document,
      l = u.getComputedStyle || globalThis.getComputedStyle,
      c = t.resources.scope(),
      d = new Map(),
      A = new Map(),
      R = new Map(),
      Z = new Map(),
      fe = new Map();
    let T = null,
      xe = null,
      Te = 0,
      $e = !1;
    const et = (S, W, ce, Ae, Ge = !1) => t.motion.animate(W, ce, Ae, S, Ge),
      Qe = (S) =>
        S.matches('[data-shortcut-modal="settings"]')
          ? "settings"
          : S.matches(".csb-delete-dialog")
            ? "delete"
            : null,
      de = (S) => (x ? x.rectOf(S) : ne(S));
    function ne(S) {
      if (!S?.isConnected) return null;
      const W = t.geometry?.rect
          ? t.geometry.rect(S)
          : S.getBoundingClientRect(),
        ce = t.geometry?.viewport ? t.geometry.viewport() : null,
        Ae = ce ? ce.width : u.innerWidth,
        Ge = ce ? ce.height : u.innerHeight;
      return W.width > 0 &&
        W.height > 0 &&
        W.right > 0 &&
        W.bottom > 0 &&
        W.left < Ae &&
        W.top < Ge
        ? W
        : null;
    }
    function $(S, W, ce, Ae) {
      const Ge = et("surface-exit", W, ce, Ae);
      return (S.push(Ge), Ge);
    }
    function ze() {
      const timing = b.surfaceTiming();
      return studio.blocked("surface")
        ? {
            ...timing,
            factor: 0,
          }
        : timing;
    }
    function at(S, W, ce, Ae) {
      const Ge = Ae || [S];
      let pt = null;
      if (ce === "surface") {
        let Q = 0;
        for (const be of Ge) {
          const We = document.createTreeWalker(be, 1);
          do {
            if (++Q > 5e3) return null;
          } while (We.nextNode());
        }
      } else {
        pt = t.planClone(Ge, 1e3, Ae ? 1 : 0, Ae ? S : null);
        if (t.enabled()) {
          if (!pt) return null;
        } else {
          let Q = 0;
          for (const be of Ge) {
            const We = document.createTreeWalker(be, 1);
            do if (++Q > 1e3) return null;
            while (We.nextNode());
          }
          if (!t.legacyCloneSafe(Ge, Ae ? S : null)) return null;
        }
      }
      try {
        const Q = S.cloneNode(!Ae);
        if (Ae) for (const We of Ae) Q.appendChild(We.cloneNode(!0));
        const be = S.tagName === "DIALOG" ? document.createElement("div") : Q;
        return (
          be !== Q &&
            ((be.className = S.className),
            S.hasAttribute(SURFACE_ATTR) &&
              be.setAttribute(SURFACE_ATTR, S.getAttribute(SURFACE_ATTR)),
            be.append(...Q.childNodes)),
          sanitizeCloneTree(be),
          (be.inert = !0),
          be.classList?.add
            ? be.classList.add("claude-ghost")
            : typeof be.className == "string" &&
              (be.className =
                (be.className ? be.className + " " : "") + "claude-ghost"),
          be.setAttribute("aria-hidden", "true"),
          be.setAttribute(GHOST_ATTR, ce),
          be.removeAttribute("role"),
          be.removeAttribute("aria-modal"),
          Object.assign(be.style, {
            position: "fixed",
            positionAnchor: "auto",
            positionArea: "none",
            positionTryFallbacks: "none",
            left: W.left + "px",
            top: W.top + "px",
            right: "auto",
            bottom: "auto",
            width: W.width + "px",
            height: W.height + "px",
            maxWidth: "none",
            maxHeight: "none",
            margin: "0",
            boxSizing: "border-box",
            overflow: "hidden",
            contain: "layout paint",
            backfaceVisibility: "hidden",
            transform: "none",
            translate: "none",
            scale: "none",
            rotate: "none",
            pointerEvents: "none",
            zIndex: ce === "surface" ? "2147483001" : "2147483000",
          }),
          t.finishClone(pt),
          be
        );
      } catch (error) {
        return (
          console.warn("[claude-suite] surface exit copy failed:", error),
          null
        );
      }
    }
    function Re(S) {
      const W = fe.get(S);
      W &&
        (fe.delete(S),
        S.style.getPropertyValue("--claude-cross-origin") === W.applied &&
          (W.value
            ? S.style.setProperty("--claude-cross-origin", W.value, W.priority)
            : S.style.removeProperty("--claude-cross-origin")));
    }
    function spatialOrigin(S, writes = null) {
      if (S.matches(MODEL_PICKER) && S.isConnected) {
        for (const st of document.querySelectorAll(
          'button[aria-controls][aria-expanded="true"]',
        ))
          if (st.getAttribute("aria-controls") === S.id) return st;
        return;
      }
      if (
        !S.isConnected ||
        !S.matches("[data-anchor-side]") ||
        !S.matches('[role="menu"], [role="listbox"], [data-trigger-menu]')
      )
        return;
      const attribute = S.getAttribute("data-anchor-side");
      if (!q.has(attribute)) return;
      const ce = de(S);
      if (!ce) return;
      const Ae = attribute === "top" || attribute === "bottom",
        positionAnchor = S.style.positionAnchor,
        pt = [];
      for (const st of document.querySelectorAll(
        '[aria-haspopup][aria-expanded="true"]',
      )) {
        if (S.contains(st) || st.closest(`[${GHOST_ATTR}]`)) continue;
        const vt = de(st);
        if (!vt) continue;
        const _t = (st.getAttribute("aria-controls") || "")
            .split(/\s+/)
            .filter(Boolean),
          Be =
            positionAnchor &&
            [st, st.parentElement].some(
              (Ta) =>
                Ta &&
                l(Ta)
                  .anchorName?.split(/[,\s]+/)
                  .includes(positionAnchor),
            ),
          St = _t.reduce(
            (Ta, Ma) => {
              const elementById = document.getElementById(Ma);
              return Math.max(
                Ta,
                elementById === S ? 2 : elementById && (elementById.contains(S) || S.contains(elementById)) ? 1 : 0,
              );
            },
            Be ? 2 : 0,
          );
        if (_t.length && !St) continue;
        const Mt = Ae ? G(vt) : _(vt),
          zt = Ae ? ce.left : ce.top,
          Ee = Ae ? ce.width : ce.height,
          yt = Math.abs(
            attribute === "bottom"
              ? ce.top - vt.bottom
              : attribute === "top"
                ? ce.bottom - vt.top
                : attribute === "right"
                  ? ce.left - vt.right
                  : ce.right - vt.left,
          ),
          Tt = Math.max(0, zt - Mt, Mt - zt - Ee),
          qt = yt + Tt * 2;
        (St || qt < 64) &&
          pt.push({
            trigger: st,
            exact: St,
            score: qt,
            cross: Mt,
            start: zt,
            length: Ee,
          });
      }
      pt.sort(
        (st, vt) => Number(vt.exact) - Number(st.exact) || st.score - vt.score,
      );
      const Q = pt[0];
      if (!Q || (!Q.exact && pt[1] && pt[1].score - Q.score < 4)) return;
      const be = `${Math.max(0, Math.min(100, ((Q.cross - Q.start) / Q.length) * 100)).toFixed(2)}%`;
      let We = fe.get(S);
      return (
        We ||
          ((We = {
            value: S.style.getPropertyValue("--claude-cross-origin"),
            priority: S.style.getPropertyPriority("--claude-cross-origin"),
            applied: be,
          }),
          fe.set(S, We)),
        (We.trigger = Q.trigger),
        (We.applied = be),
        writes ? writes.push([S, "--claude-cross-origin", be]) :
          t.style.property(S, "--claude-cross-origin", be),
        Q.trigger
      );
    }
    function Pe(S, W) {
      return S.matches(MODEL_PICKER)
        ? "model"
        : W?.closest('[class*="_composerHero"]')
          ? W.querySelector(':scope > [class*="_workspaceLabel"]')
            ? "workspace"
            : W.querySelector(':scope > [class*="_seatLabel"]')
              ? "agent"
              : ""
          : "";
    }
    function se(S) {
      return S.getAttribute("role") === "group"
        ? "catalog"
        : S.querySelector(':scope > [class*="_groups"]')
          ? "effort"
          : "summary";
    }
    const ke = (S, W) =>
      W === "model"
        ? S.querySelector(':scope > [class*="_groups"]')
        : S.querySelector(':scope > [class*="_viewport"]');
    function Oe(S, W, ce, writes) {
      const Ae = de(W);
      if (!ce || !Ae) return;
      const Ge = Math.abs(ce.bottom - Ae.top) < Math.abs(ce.top - Ae.bottom),
        pt = Math.max(0, Math.min(ce.width, G(Ae) - ce.left));
      return (
        writes ? writes.push([S, "--claude-picker-origin", `${pt}px ${Ge ? "bottom" : "top"}`]) :
          t.style.property(S, "--claude-picker-origin", `${pt}px ${Ge ? "bottom" : "top"}`),
        Ge ? 5 : -5
      );
    }
    function i(S, W, writes) {
      ((W.rect = de(S) || W.rect),
        W.kind &&
          W.trigger &&
          (W.offset = Oe(S, W.trigger, W.rect, writes) ?? W.offset),
        (!writes || !W.origin) && (W.origin = l(S).transformOrigin),
        W.kind && (W.scroll = ke(S, W.kind)?.scrollTop || 0),
        W.kind === "model" && (W.children = Array.from(S.children)));
    }
    function readSurfaces() {
      const writes = [];
      if ($e) return writes;
      for (const panel of fe.keys()) {
        if (panel.isConnected) spatialOrigin(panel, writes);
        else writes.push([panel]);
      }
      for (const [panel, state] of d) {
        if (!state.animation) state.rect = de(panel) || state.rect;
      }
      for (const [panel, state] of R) {
        if (!state.animation && panel.isConnected) i(panel, state, writes);
      }
      return writes;
    }
    function commitSurfaces(writes) {
      Te = 0;
      if ($e) return;
      for (const [panel, key, value] of writes) {
        if (!key) Re(panel);
        else if (panel.isConnected) t.style.property(panel, key, value);
      }
    }
    function F() {
      if (!$e && !Te && (d.size || R.size || fe.size))
        Te = t.schedulePipeline(readSurfaces, null, commitSurfaces);
    }
    function onScroll(target) {
      const source = target?.target ?? target;
      if (source === document) return F();
      // Scrolling the menu itself changes its saved offset only. A distant
      // conversation cannot displace an anchor in a fixed sidebar.
      for (const [panel, state] of R) {
        if (source === panel || panel.contains(source)) {
          if (state.kind) state.scroll = ke(panel, state.kind)?.scrollTop || 0;
        } else if (source?.contains?.(panel) || (state.trigger && source?.contains?.(state.trigger))) return F();
      }
      for (const [panel, origin] of fe)
        if (source?.contains?.(panel) || (origin.trigger && source?.contains?.(origin.trigger))) return F();
      for (const panel of d.keys()) if (source?.contains?.(panel)) return F();
    }
    const O =
        typeof u.ResizeObserver == "function"
          ? c.observer(u.ResizeObserver, F)
          : null,
      n = (S) =>
        samplePoseTrack(S.track, S.animation) || {
          pose: X,
          velocity: null,
        },
      w = (S) => n(S).pose;
    const nativeSidebarMenus = new Map();
    function rememberNativeSidebarMenu(panel, spatialTrigger) {
      if (nativeSidebarMenus.has(panel)) return;
      const queued = sidebarMenuOpeners.get(document);
      const fromSuite = queued && u.performance.now() - queued.at < 750;
      const trigger = fromSuite ? queued.button : spatialTrigger || xe?.button;
      if (
        !trigger?.closest?.('nav.csb, header, [data-shortcut-modal="settings"]') ||
        (!fromSuite &&
          !spatialTrigger &&
          u.performance.now() - (xe?.at ?? -Infinity) >= 650)
      )
        return;
      if (fromSuite) sidebarMenuOpeners.delete(document);
      const point = fromSuite && queued.point;
      const anchor = {
        button: trigger,
        rect: fromSuite ? queued.rect : de(trigger),
        point,
      };
      const row = trigger.closest("[data-csb-row]");
      const setActiveRow = (active) => {
        if (!row) return;
        if (active) row.setAttribute("data-claude-sidebar-menu-anchor", "");
        else if (
          ![...nativeSidebarMenus.values()].some(
            (state) =>
              state.row === row && state.panel !== panel && R.has(state.panel),
          )
        ) {
          row.removeAttribute("data-claude-sidebar-menu-anchor");
        }
      };
      const observer =
        typeof u.MutationObserver === "function"
          ? new u.MutationObserver(() => {
              if (!panel.isConnected) return;
              const phase = panel.getAttribute("data-menu-phase");
              if (phase === "dismiss" || phase === "replace") Ze(panel, false);
              else if (phase === "enter" && !R.has(panel)) {
                panel.removeAttribute("data-claude-sidebar-menu");
                De(panel, trigger);
              }
            })
          : null;
      observer?.observe(panel, {
        attributes: true,
        attributeFilter: ["data-menu-phase"],
      });
      nativeSidebarMenus.set(panel, {
        anchor,
        observer,
        panel,
        row,
        setActiveRow,
      });
    }
    function forgetNativeSidebarMenu(panel) {
      const state = nativeSidebarMenus.get(panel);
      if (!state) return;
      state.observer?.disconnect();
      nativeSidebarMenus.delete(panel);
      state.setActiveRow(false);
      panel.removeAttribute("data-claude-sidebar-menu");
    }
    function sidebarHoverAnchor(id) {
      if (id === null) return null;
      for (const row of document.querySelectorAll("nav.csb [data-csb-row]")) {
        if (row.getAttribute("data-csb-row") === id) return row;
      }
      return null;
    }
    function M(S, W) {
      const menu = nativeSidebarMenus.get(S)?.anchor;
      if (menu) {
        const { button, point, rect } = menu;
        return {
          button,
          rect: point
            ? {
                left: point.x,
                top: point.y,
                width: 0,
                height: 0,
              }
            : de(button) || rect,
          point,
        };
      }
      const hoverOwner = S.getAttribute("data-claude-sidebar-info");
      if (hoverOwner !== null) {
        const row = sidebarHoverAnchor(hoverOwner);
        const bounds = de(row);
        if (!bounds)
          return {
            button: row,
            rect: null,
          };
        const opensLeft = parseFloat(S.style.left) < bounds.left;
        return {
          button: row,
          rect: {
            left: opensLeft ? bounds.left : bounds.right,
            top: _(bounds),
            width: 0,
            height: 0,
          },
        };
      }
      if (!W && S.hasAttribute("data-claude-sidebar-preview"))
        W = document.querySelector("nav.csb .csb-v2-preview-trigger");
      const ce = S.matches(".csb-menu:not(.csb-view-options)")
        ? S.getAttribute("data-csb-menu-owner")
        : null;
      let Ae = W;
      if (
        (!Ae &&
          S.matches(".csb-view-options") &&
          (Ae = document.querySelector(".csb-options-trigger")),
        !Ae && ce)
      ) {
        const Ge = u.CSS?.escape ? u.CSS.escape(ce) : ce.replace(/"/g, '\\"');
        Ae =
          document.querySelector(`[data-csb-row="${Ge}"]`)?.querySelector(
            "[data-csb-menu-btn]",
          ) || null;
      }
      if (
        !Ae &&
        xe &&
        u.performance.now() - xe.at < 650 &&
        (!xe.button || !S.contains(xe.button))
      ) {
        Ae = xe.button?.isConnected ? xe.button : null;
        const Ge = Ae ? de(Ae) : xe.rect;
        return {
          button: Ae,
          rect: Ge || xe.rect,
        };
      }
      return {
        button: Ae || null,
        rect: Ae ? de(Ae) : null,
      };
    }
    function re(S, W, ce = null, exact = false) {
      if (!S)
        return {
          origin: "50% 50%",
          dx: 0,
          dy: -6,
        };
      if (W) {
        const Ae = G(W),
          Ge = _(W),
          pt = Math.max(0, Math.min(S.width, Ae - S.left)),
          Q = Math.max(0, Math.min(S.height, Ge - S.top)),
          be = exact ? h(Ae - S.left - pt, 64) : h((Ae - G(S)) * 0.13, 15),
          We = exact ? h(Ge - S.top - Q, 64) : h((Ge - _(S)) * 0.13, 15);
        return {
          origin: `${pt.toFixed(1)}px ${Q.toFixed(1)}px`,
          dx: Number(be.toFixed(2)),
          dy: Number(We.toFixed(2)),
        };
      }
      return ce === "top"
        ? {
            origin: "50% 100%",
            dx: 0,
            dy: 8,
          }
        : ce === "bottom"
          ? {
              origin: "50% 0%",
              dx: 0,
              dy: -8,
            }
          : ce === "right"
            ? {
                origin: "0% 50%",
                dx: -8,
                dy: 0,
              }
            : ce === "left"
              ? {
                  origin: "100% 50%",
                  dx: 8,
                  dy: 0,
                }
              : {
                  origin: "50% 0%",
                  dx: 0,
                  dy: -6,
                };
    }
    function he(S, W) {
      const ce = de(S);
      if (!ce) return;
      const { rect } = M(S, W),
        Ge = re(ce, rect, S.getAttribute("data-anchor-side"));
      (t.style.property(S, "--claude-menu-origin", Ge.origin),
        t.style.property(S, "--claude-menu-dx", `${Ge.dx}px`),
        t.style.property(S, "--claude-menu-dy", `${Ge.dy}px`));
    }
    function He(S, W, ce, Ae, Ge, pt = "claude-popup-enter", Q = null) {
      W.track = t.motion.poseTransition(ce, X, Ae, Ge, Q);
      let We;
      try {
        We = et(
          "popup",
          S,
          H(W.track, ({x,y,scale}) => Y({x,y,scale})),
          {
            id: pt,
            ...W.track.timing,
            fill: "both",
          },
        );
      } catch {
        ((W.animation = null), (W.track = null));
        return;
      }
      W.animation = We;
      const st = () => {
        if (W.animation === We) {
          ((W.animation = null),
            (W.track = null),
            We.cancel(),
            S.isConnected && i(S, W));

        }
      };
      We.finished.then(st, st);
    }
    function De(S, W) {
      const nativeMenu = nativeSidebarMenus.has(S);
      const hoverOwner = S.getAttribute("data-claude-sidebar-info");
      const sidebarPopup =
        (nativeMenu && !!nativeSidebarMenus.get(S)?.anchor.button?.closest?.("nav.csb")) ||
        hoverOwner !== null ||
        S.matches(".csb-menu, [data-claude-sidebar-preview]");
      if (
        (!nativeMenu && S.closest("[data-menu-phase]")) ||
        R.has(S) ||
        (sidebarPopup && y.matches(N))
      )
        return;
      const ce = Pe(S, W);
      ce && (S.dataset.claudeComposerMenu = ce);
      const Ae = ze(),
        Ge = de(S),
        pt = ce ? (Oe(S, W, Ge) ?? (ce === "model" ? 5 : -5)) : 0;
      if (!Ge || !Ae.factor || document.visibilityState !== "visible" || !S.animate)
        return;
      const Q = S.matches('[role="dialog"]'),
        be = M(S, W),
        We = be.button || W || null,
        st = re(Ge, be.rect, S.getAttribute("data-anchor-side"), sidebarPopup);
      if (!ce && be.rect) t.style.property(S, "transform-origin", st.origin);
      const vt = S.matches('.csb-view-options, [class*="_viewOptionsMenu"]'),
        _t =
          (nativeMenu && "sidebar-native-menu") ||
          (hoverOwner !== null && "sidebar-hover-card") ||
          (ce && We) ||
          S.style.positionAnchor ||
          (vt
            ? "view-options"
            : S.matches(".csb-menu")
              ? "session"
              : S.classList[0]) ||
          S.getAttribute("role"),
        Be = Z.get(_t);
      for (const [Ea, La] of Z)
        Ea !== _t &&
          (!ce || !La.kind) &&
          !(sidebarPopup && La.sidebarPopup) &&
          La.remove();
      const St = be.rect && !ce ? st.origin : l(S).transformOrigin,
        Mt =
          hoverOwner ??
          (!vt && S.matches(".csb-menu")
            ? S.getAttribute("data-csb-menu-owner")
            : null),
        yt =
          Be &&
          (Be.panel === S ||
            (Mt !== null
              ? Be.rowOwner === Mt
              : Be.trigger && We
                ? Be.trigger === We
                : !!(S.id && Be.panelId === S.id))) &&
          Be.kind === ce &&
          Be.dialog === Q &&
          Be.origin === St &&
          j.every((Ea) => Math.abs(Be.rect[Ea] - Ge[Ea]) < 1)
            ? n(Be)
            : null,
        Tt = ce ? 0 : st.dx,
        qt = ce ? pt : st.dy,
        Ta = yt?.pose ?? {
          opacity: 0,
          scale: sidebarPopup ? 0.82 : Q || ce ? 0.9 : 0.87,
          x: Tt,
          y: qt,
        };
      Be?.remove();
      const Ma = {
        key: _t,
        trigger: We,
        anchorRect: be.rect,
        rect: Ge,
        kind: ce,
        dialog: Q,
        offset: pt,
        dx: Tt,
        dy: qt,
        origin: St,
        rowOwner: Mt,
        nativeMenu,
        sidebarPopup,
        point: be.point,
        sidebarZ: sidebarPopup ? parseInt(l(S).zIndex, 10) : 0,
        layer: null,
        view: ce === "model" ? se(S) : "",
      };
      (ce === "model" && (Ma.children = Array.from(S.children)),
        He(
          S,
          Ma,
          Ta,
          (Q ? Ae.enter * 0.7 : Ae.popupEnter + (ce ? 40 : 45)) *
            Ae.factor *
            (yt ? Math.max(0.5, (1 - Ta.opacity) / 0.8) : 1),
          "cubic-bezier(.22, 1, .36, 1)",
          "claude-popup-enter",
          yt?.velocity,
        ),
        R.set(S, Ma),
        O?.observe(S));
      if (nativeMenu && Ma.animation) {
        S.setAttribute("data-claude-sidebar-menu", "live");
        nativeSidebarMenus.get(S)?.setActiveRow(true);
      }
    }
    function Ze(S, W) {
      const ce = R.get(S);
      if (!ce) return;
      (R.delete(S), O?.unobserve(S));
      const Ae = n(ce),
        pose = Ae.pose;
      const ownNativeAnimation =
        ce.nativeMenu && S.hasAttribute("data-claude-sidebar-menu");
      const currentAnchor = ce.sidebarPopup && M(S, null);
      ce.rowOwner = S.getAttribute("data-claude-sidebar-info") ?? ce.rowOwner;
      ce.animation?.cancel();
      ce.layer?.remove();
      if (ownNativeAnimation) {
        S.setAttribute("data-claude-sidebar-menu", "returning");
        nativeSidebarMenus.get(S)?.setActiveRow(false);
      }
      if (
        (W && !ce.sidebarPopup && !(ce.kind && W === "composer")) ||
        (S.hasAttribute("data-menu-phase") && !ownNativeAnimation)
      )
        return;
      const { key: pt, rect, kind, dialog } = ce,
        st = ze();
      if (
        (S.hasAttribute("data-claude-sidebar-preview") && y.matches(N)) ||
        !st.factor ||
        document.visibilityState !== "visible" ||
        pose.opacity <= 0.02 ||
        rect.right <= 0 ||
        rect.bottom <= 0 ||
        rect.left >= u.innerWidth ||
        rect.top >= u.innerHeight
      )
        return;
      if ((Z.get(pt)?.remove(), kind))
        for (const qt of Z.values()) qt.kind && qt.remove();
      const vt = at(S, rect, "popup");
      if (!vt) {
        if (ownNativeAnimation) S.removeAttribute("data-claude-sidebar-menu");
        return;
      }
      if (ownNativeAnimation)
        vt.setAttribute("data-claude-sidebar-menu", "ghost");
      if (ce.sidebarPopup)
        vt.style.zIndex = String(Math.max(1, (ce.sidebarZ || 80) - 1));
      const _t =
          currentAnchor?.rect ||
          (ce.point ? ce.anchorRect : de(ce.trigger) || ce.anchorRect),
        Be =
          _t && !kind
            ? re(rect, _t, S.getAttribute("data-anchor-side"), ce.sidebarPopup)
            : {
                origin: ce.origin,
                dx: ce.dx || 0,
                dy: kind ? ce.offset : ce.dy || 0,
              },
        St = Be.origin || ce.origin;
      if (
        ((vt.style.transformOrigin = St),
        kind && (vt.style.zIndex = "980"),
        document.body.appendChild(vt),
        kind && ce.scroll)
      ) {
        const qt = ke(vt, kind);
        qt && (qt.scrollTop = ce.scroll);
      }
      const Mt = {
          opacity: 0,
          scale: ce.sidebarPopup ? 0.82 : dialog || kind ? 0.9 : 0.85,
          x: kind ? 0 : Be.dx,
          y: kind ? ce.offset : Be.dy,
        },
        zt = t.motion.poseTransition(
          pose,
          Mt,
          (dialog ? st.exit * 0.92 : st.popupExit + (kind ? 30 : 35)) * st.factor,
          st.easeIn,
          Ae.velocity,
        );
      let Ee;
      try {
        Ee = et(
          "popup-exit",
          vt,
          H(zt, (qt) => Y(qt)),
          {
            id: "claude-popup-exit",
            ...zt.timing,
            fill: "both",
          },
        );
      } catch {
        vt.remove();
        return;
      }
      const yt = {
        rect,
        kind,
        dialog,
        origin: St,
        trigger: ce.trigger,
        panel: S,
        panelId: S.id,
        rowOwner: ce.rowOwner,
        sidebarPopup: ce.sidebarPopup,
        track: zt,
        animation: Ee,
        remove: Tt,
      };
      function Tt() {
        (Z.get(pt) === yt && Z.delete(pt), Ee.cancel(), vt.remove());
      }
      (Z.set(pt, yt), Ee.finished.then(Tt, Tt));
    }
    function swapModelPane(S) {
      const W = R.get(S),
        ce = se(S);
      if (!W || W.view === ce) return;
      const { rect, children, scroll } = W,
        Q = ce === "summary" ? -1 : 1,
        be = w(W);
      (W.animation?.cancel(),
        (W.animation = null),
        (W.track = null),
        W.layer?.remove(),
        (W.view = ce),
        i(S, W));
      const We = ze();
      if (!We.factor || !rect || !W.rect) return;
      const st = at(S, rect, "popup", children);
      if (st) {
        ((st.style.zIndex = "980"), document.body.appendChild(st));
        const vt = ke(st, "model");
        vt && (vt.scrollTop = scroll || 0);
        let _t;
        try {
          _t = et(
            "menu-pane",
            st,
            [
              {
                opacity: be.opacity,
                translate: "0 0",
              },
              {
                opacity: 0,
                translate: `${-Q * 4}px 0`,
              },
            ],
            {
              id: "claude-menu-pane-exit",
              duration: We.popupExit * We.factor,
              easing: We.easeIn,
              fill: "both",
            },
          );
        } catch {
          st.remove();
        }
        if (_t) {
          const Be = () => {
            (W.layer?.node === st && (W.layer = null),
              _t.cancel(),
              st.remove());
          };
          ((W.layer = {
            node: st,
            remove: Be,
          }),
            _t.finished.then(Be, Be));
        }
      }
      He(
        S,
        W,
        {
          opacity: 0.2,
          scale: 0.985,
          x: 0,
          y: Q * 4,
        },
        (We.popupEnter + 20) * We.factor,
        We.easeOut,
        "claude-menu-pane-enter",
      );
    }
    function we(S) {
      const W =
        (isElement(S.target) ? S.target : S.target?.parentElement)?.closest?.(
          'button,[role="button"],[role="menuitem"],[aria-haspopup],[data-context-menu-trigger]',
        ) || null;
      if (!W || W.closest(`[${GHOST_ATTR}]`)) return null;
      const ce = de(W);
      return (
        ce &&
          (xe = {
            button: W,
            rect: ce,
            at: u.performance.now(),
          }),
        W
      );
    }
    function Me(S) {
      if (S.button !== void 0 && S.button !== 0) {
        we(S);
        return;
      }
      Ne(S);
    }
    function Ne(S) {
      const W = we(S);
      if (!W) {
        (!T || u.performance.now() - T.at >= 400) && (T = null);
        return;
      }
      const ce =
        document.querySelector(p) || document.querySelector("nav.csb .csb-settings button");
      let Ae = null,
        Ge = null;
      W.matches(".csb-menu-item-danger,.csb-add-workspace")
        ? ((Ae = "delete"),
          (Ge = W.matches(".csb-add-workspace")
            ? W
            : document.querySelector(
                'nav.csb [data-csb-menu-btn][aria-expanded="true"]',
              )))
        : ce?.getAttribute("aria-expanded") === "true" &&
          W.closest('[role="menu"]') &&
          ((Ae = "settings"), (Ge = ce));
      const pt = Ae ? de(W) : null;
      pt
        ? ((T = {
            kind: Ae,
            rect: pt,
            button: W,
            fallback: Ge,
            at: u.performance.now(),
          }),
          x &&
            x.recordAnchor(`surface:${Ae}`, pt, {
              button: W,
              fallback: Ge,
            }))
        : S.type === "click" &&
          (!T || u.performance.now() - T.at >= 400) &&
          (T = null);
    }
    function Ue(S, W, ce, Ae, Ge) {
      const pt = [
          {
            opacity: ce,
          },
          {
            opacity: 1,
          },
        ],
        Q = {
          duration: Ae,
          easing: Ge,
          fill: "both",
        };
      if (W) return et("backdrop", W, pt, Q);
      if (S.tagName !== "DIALOG") return null;
      try {
        const be = et("backdrop", S, pt, {
          ...Q,
          pseudoElement: "::backdrop",
        });
        if (be.effect.pseudoElement === "::backdrop") return be;
        be.cancel();
      } catch {}
      return null;
    }
    function ut(S) {
      const W = A.get(S),
        ce = W && {
          ...samplePoseTrack(W.track, W.animation),
          rect: W.rect,
          veil: W.veilStart * (1 - a(W.veilAnimation)),
          content: W.contentStart * (1 - a(W.contentAnimations[0])),
        };
      for (const Ae of A.values()) Ae.remove();
      return ce;
    }
    function mt(S) {
      (S.animation?.cancel(), S.veilAnimation?.cancel());
      for (const W of S.contentAnimations) W.cancel();
      ((S.contentAnimations = []),
        (S.animation = S.veilAnimation = null),
        (S.track = null),
        S.panel.removeAttribute("data-claude-surface-phase"),
        (S.rect = de(S.panel) || S.rect));
    }
    function open(S) {
      const W = spatialOrigin(S),
        ce = Qe(S);
      if (!ce) {
        if (
          (S.matches("[data-context-menu]") &&
            (he(S, W), rememberNativeSidebarMenu(S, W)),
          S.matches('[role="dialog"][aria-modal="true"]'))
        )
          for (const Mt of A.values()) Mt.remove();
        De(S, W);
        return;
      }
      for (const Mt of Z.values()) Mt.remove();
      if (d.has(S)) return;
      let Ae = T?.kind === ce && u.performance.now() - T.at < 800 ? T : null;
      if (((T = null), x)) {
        const Mt = x.consumeAnchor(`surface:${ce}`, 800);
        !Ae &&
          Mt &&
          (Ae = {
            kind: ce,
            rect: Mt.rect,
            button: Mt.meta?.button,
            fallback: Mt.meta?.fallback,
            at: Mt.at,
          });
      }
      (!Ae &&
        xe &&
        u.performance.now() - xe.at < 800 &&
        (Ae = {
          kind: ce,
          rect: xe.rect,
          button: xe.button,
          fallback: xe.button,
          at: xe.at,
        }),
        (xe = null));
      const Ge = ze(),
        pt = ut(ce);
      S.setAttribute(SURFACE_ATTR, ce);
      const Q = de(S),
        be =
          ce === "settings" &&
          S.previousElementSibling?.matches('[aria-hidden="true"]')
            ? S.previousElementSibling
            : null,
        We = {
          panel: S,
          kind: ce,
          intent: Ae,
          rect: Q,
          animation: null,
          veilAnimation: null,
          contentAnimations: [],
        };
      if (
        (d.set(S, We),
        O?.observe(S),
        !Q ||
          !Ge.factor ||
          document.visibilityState !== "visible" ||
          typeof S.animate != "function")
      )
        return;
      const isSet = ce === "settings",
        st = pt?.pose ? r(pt.rect, pt.pose) : Ae?.rect,
        hp = (fr, ar, opacity) => {
          if (!ar)
            return {
              x: 0,
              y: 10,
              sx: 0.955,
              sy: 0.955,
              opacity,
            };
          const p0 = z(fr, ar, opacity),
            gm = Math.sqrt(Math.max(0.04, p0.sx) * Math.max(0.04, p0.sy)),
            ub = Math.max(0.24, Math.min(0.65, gm * 1.45));
          return {
            x: p0.x,
            y: p0.y,
            sx: Math.max(0.2, Math.min(0.85, ub * 0.7 + p0.sx * 0.3)),
            sy: Math.max(0.2, Math.min(0.85, ub * 0.7 + p0.sy * 0.3)),
            opacity,
          };
        },
        vt = pt?.pose
          ? z(Q, st, pt.pose.opacity)
          : isSet
            ? hp(Q, st, 0)
            : z(Q, st, 0.26),
        _t = Math.max(
          Math.abs(vt.x) / Q.width,
          Math.abs(vt.y) / Q.height,
          1 - vt.sx,
          1 - vt.sy,
        ),
        Be =
          (st
            ? Ge.enter * (isSet ? 1.18 : 0.85)
            : isSet
              ? Ge.enter * 1.04
              : Ge.enter * 0.94) *
          Ge.factor *
          (pt ? Math.min(1, Math.max(0.52, _t + 0.25)) : 1),
        eIn = isSet ? "cubic-bezier(0.22, 0.68, 0.26, 1)" : Ge.easeOut,
        eSoft = isSet ? "cubic-bezier(0.22, 1, 0.36, 1)" : Ge.easeOut;
      S.setAttribute("data-claude-surface-phase", "enter");
      const St = pt ? transformPoseVelocity(pt.velocity, pt.rect, Q) : null;
      ((We.track = t.motion.poseTransition(vt, REST_POSE, Be, eIn, St)),
        (We.veilStart = pt?.veil ?? 0),
        (We.contentStart = pt?.content ?? 0));
      try {
        ((We.animation = et("surface", S, H(We.track, pose => ({transform:v(pose).transform})), {
          id: "claude-surface-enter",
          ...We.track.timing,
          fill: "both",
        })),
          (We.veilAnimation = Ue(
            S,
            be,
            We.veilStart,
            isSet ? Be * 0.92 : Ge.veil * Ge.factor,
            eSoft,
          )));
        // A host dialog can contain glass at any depth. Only transform the
        // live surface. The sibling backdrop owns its separate opacity track.
        const animation = We.animation,
          Ee = () => {
            We.animation === animation && mt(We);
          };
        animation.finished.then(Ee, Ee);
      } catch {
        mt(We);
      }
    }
    function E(S) {
      return (
        de(S.intent?.fallback) ||
        (S.kind === "settings" && S.intent
          ? de(
              document.querySelector(p) ||
                document.querySelector("nav.csb .csb-settings button"),
            )
          : null) ||
        (S.intent?.button?.closest('[role="menu"]')
          ? null
          : de(S.intent?.button))
      );
    }
    function close(S, W) {
      const ce = d.get(S);
      if (!ce) {
        (Ze(S, W), Re(S), forgetNativeSidebarMenu(S));
        return;
      }
      (d.delete(S), O?.unobserve(S));
      const { kind, rect } = ce,
        pt = ze(),
        Q = samplePoseTrack(ce.track, ce.animation) || {
          pose: REST_POSE,
          velocity: null,
        },
        pose = Q.pose,
        We = s(ce.contentStart ?? 1, 1, a(ce.contentAnimations[0])),
        st = s(ce.veilStart ?? 1, 1, a(ce.veilAnimation)),
        isSet = kind === "settings",
        ra = E(ce),
        vt =
          rect &&
          (isSet
            ? (() => {
                if (!ra)
                  return {
                    x: 0,
                    y: 10,
                    sx: 0.955,
                    sy: 0.955,
                    opacity: 0,
                  };
                const p0 = z(rect, ra, 0),
                  gm = Math.sqrt(Math.max(0.04, p0.sx) * Math.max(0.04, p0.sy)),
                  ub = Math.max(0.24, Math.min(0.65, gm * 1.45));
                return {
                  x: p0.x,
                  y: p0.y,
                  sx: Math.max(0.2, Math.min(0.85, ub * 0.7 + p0.sx * 0.3)),
                  sy: Math.max(0.2, Math.min(0.85, ub * 0.7 + p0.sy * 0.3)),
                  opacity: 0,
                };
              })()
            : z(rect, ra, 0));
      if (
        (mt(ce),
        !rect || !pt.factor || document.visibilityState !== "visible" || !S.animate)
      )
        return;
      A.get(kind)?.remove();
      let _t = at(S, rect, "surface");
      if (!_t) {
        const cs = l(S),
          px = document.createElement("div");
        px.className = "claude-surface-proxy";
        Object.assign(px.style, {
          position: "fixed",
          left: rect.left + "px",
          top: rect.top + "px",
          width: rect.width + "px",
          height: rect.height + "px",
          maxWidth: "none",
          maxHeight: "none",
          margin: "0",
          boxSizing: "border-box",
          borderRadius: cs.borderRadius,
          background: cs.background,
          boxShadow: cs.boxShadow,
          border: cs.border,
          outline: cs.outline,
          backdropFilter: cs.backdropFilter,
          pointerEvents: "none",
          zIndex: "2147483001",
        });
        _t = px;
      }
      ((_t.style.overflow = "hidden"),
        _t.setAttribute("data-claude-surface-phase", "exit"));
      const container = document.createElement("div");
      ((container.className = "claude-surface-scrim"),
        (container.inert = !0),
        container.setAttribute("aria-hidden", "true"),
        document.body.append(container, _t));
      const St = pt.exit * (isSet ? 1.15 : 0.87) * pt.factor,
        eOut = isSet ? "cubic-bezier(0.36, 0.04, 0.32, 1)" : pt.easeIn,
        Mt = t.motion.poseTransition(pose, vt, St, eOut, Q.velocity),
        zt = [];
      let Ee, yt, Tt;
      try {
        ((Ee = $(zt, _t, H(Mt, v), {
          id: "claude-surface-exit",
          ...Mt.timing,
          fill: "both",
        })),
          (yt = $(
            zt,
            container,
            [
              {
                opacity: st,
              },
              {
                opacity: 0,
              },
            ],
            {
              duration: St * (isSet ? 0.85 : 0.8),
              easing: isSet ? "cubic-bezier(0.22, 1, 0.36, 1)" : pt.easeOut,
              fill: "both",
            },
          )),
          (Tt = []));
        for (const Ma of _t.children) {
          if (!t.motion.allowDecoration()) break;
          Tt.push(
            $(
              zt,
              Ma,
              [
                {
                  opacity: We,
                },
                {
                  opacity: 0,
                },
              ],
              {
                duration: St * (isSet ? 0.48 : 0.57),
                easing: isSet ? "cubic-bezier(0.4, 0, 1, 1)" : pt.easeIn,
                fill: "both",
              },
            ),
          );
        }
      } catch {
        for (const Ma of zt)
          try {
            Ma.cancel();
          } catch {}
        (_t.remove(), container.remove());
        return;
      }
      const qt = {
        rect,
        track: Mt,
        contentStart: We,
        veilStart: st,
        animation: Ee,
        veilAnimation: yt,
        contentAnimations: Tt,
        remove: Ta,
      };
      function Ta() {
        (A.get(kind) === qt && A.delete(kind), Ee.cancel(), yt.cancel());
        for (const Ma of Tt) Ma.cancel();
        (_t.remove(), container.remove());
      }
      (A.set(kind, qt), Ee.finished.then(Ta, Ta));
    }
    function oe() {
      ((T = null), (xe = null));
      sidebarMenuOpeners.delete(document);
      for (const panel of nativeSidebarMenus.keys())
        forgetNativeSidebarMenu(panel);
      for (const S of d.values()) mt(S);
      for (const S of R.values())
        (S.animation?.cancel(),
          (S.animation = null),
          (S.track = null),
          S.layer?.remove());
      for (const S of A.values()) S.remove();
      for (const S of Z.values()) S.remove();
      F();
    }
    (c.listen(document, "pointerdown", Me, !0), c.listen(document, "click", Ne, !0));
    if (x?.onScroll) c.own(x.onScroll(onScroll));
    else c.listen(document, "scroll", onScroll, {capture:true, passive:true});
    c.own(studio.subscribe(() => {
      if (studio.blocked("surface")) oe();
    }));
    c.own(b.onReset(oe));
    if (x) c.own(x.onLayoutShift(F));
    if (t.onActivity) c.own(t.onActivity(paused => { if (!paused) F(); }));
    c.own(
        o.subscribe(
          (S) => {
            const W = o.mutationElement(S);
            return (
              !!W &&
              (S.attributeName === "data-anchor-side" ||
              S.attributeName === "data-anchor-align"
                ? W.matches(OVERLAY_SELECTOR)
                : S.attributeName === "aria-expanded" &&
                  W.hasAttribute("aria-haspopup"))
            );
          },
          (S) => {
            let scanExpanded = false;
            for (const W of S) {
              const ce = o.mutationElement(W);
              if (ce?.matches(OVERLAY_SELECTOR)) spatialOrigin(ce);
              else if (ce?.getAttribute("aria-expanded") === "true") scanExpanded = true;
            }
            if (scanExpanded) {
              for (const menu of document.querySelectorAll(
                '[data-anchor-side]:is([role="menu"], [role="listbox"], [data-trigger-menu])',
              )) spatialOrigin(menu);
            }
            F();
          },
          MUTATION_ATTR,
        ),
      );
    return {
      open,
      close,
      spatialOrigin,
      swapModelPane,
      isComposerPopup: (S) => !!Pe(S, spatialOrigin(S)),
      pruneOrigins() {
        for (const S of fe.keys()) S.isConnected || Re(S);
      },
      dispose() {
        (($e = !0), c.dispose(), O?.disconnect(), oe());
        for (const S of [...fe.keys()]) Re(S);
        for (const S of document.querySelectorAll("[data-claude-composer-menu]"))
          (S.removeAttribute("data-claude-composer-menu"),
            S.style.removeProperty("--claude-picker-origin"));
        Te && t.cancel(Te);
        for (const S of d.keys()) S.removeAttribute(SURFACE_ATTR);
        (d.clear(), R.clear());
      },
    };
  }
  return {
    createClaudeSurfaceMotion,
  };
}
