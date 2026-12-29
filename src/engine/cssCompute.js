import { cssMillis } from "../engine/cssTime.js";
export default function initCssCompute(studio, commonModule, cssomModule) {
  const {
      DARK_SCHEME_QUERY,
      FORCED_COLORS_QUERY,
      MORE_CONTRAST_QUERY,
      REDUCE_MOTION_QUERY,
    } = commonModule,
    { observeCssom } = cssomModule,
    ye = new Set(["data-claude-cse-motion-policy", "data-claude-theme-ripple"]),
    B = ["disabled", "media", "href", "rel", "type", "title"],
    J = "data-claude-transient-style",
    m =
      'style:not([data-claude-transient-style]), link[rel~="stylesheet" i]:not([data-claude-transient-style])',
    D = /(?:^|[\t\n\f\r ])stylesheet(?:$|[\t\n\f\r ])/i;
  function te(N) {
    return N?.localName || N?.tagName?.toLowerCase() || "";
  }
  function I(N) {
    return D.test(N.getAttribute?.("rel") || "");
  }
  function V(N) {
    const X = te(N);
    return X !== "style" && X !== "link"
      ? !1
      : !N.hasAttribute?.(J) && (X === "style" || I(N));
  }
  function f(N) {
    for (let index = 0; index < N.length; index++) {
      const q = N[index];
      if (
        q.nodeType === 1 &&
        (V(q) || (q.childElementCount && q.querySelector?.(m)))
      )
        return !0;
    }
    return !1;
  }
  function createCssComputeCore(N, X = null) {
    const q = N?.document,
      j = () => N?.performance?.now?.() ?? Date.now();
    let G = 0,
      _ = null,
      s = null,
      h = !1,
      a = null,
      v = null,
      r = null,
      z = null,
      Y = null,
      H = null,
      K = null,
      b = null,
      u = null,
      t = null,
      o = null,
      y = null,
      x = -1,
      L = null,
      l = null,
      c = null,
      d = null,
      A = null,
      R = null,
      Z = -1,
      fe = -1,
      T = -1 / 0,
      xe = !1,
      Te = !1,
      $e = NaN,
      et = null,
      Qe = !1,
      de = "",
      ne = "",
      $ = null,
      ze = !1;
    const at = [],
      Re = [],
      Ke = new Map(),
      Pe = new Set(),
      se = {
        reads: 0,
        hits: 0,
        invalidations: 0,
        externalInvalidations: 0,
        immediateInvalidations: 0,
        canaryChecks: 0,
      },
      ke = () => {
        Te = !1;
      };
    function Oe() {
      if (!Te) {
        if (((Te = !0), typeof N?.queueMicrotask == "function"))
          try {
            N.queueMicrotask(ke);
            return;
          } catch {}
        if (typeof queueMicrotask == "function")
          try {
            queueMicrotask(ke);
            return;
          } catch {}
        Promise.resolve().then(ke);
      }
    }
    function i() {
      ((de = l?.className ?? ""),
        (ne = d?.className ?? ""),
        ($ = l?.getAttribute?.("data-theme") ?? null),
        (ze = !!d?.hasAttribute?.("data-ds-dark-theme")));
    }
    function C(Q, be) {
      !Qe && re(et, be) !== Q && (Qe = !0);
    }
    function F() {
      const Q = q?.documentElement;
      if (!Q || typeof N?.getComputedStyle != "function") return null;
      if (s && _ === Q) return s;
      try {
        ((s = N.getComputedStyle(Q)), (_ = Q));
      } catch {
        ((s = null), (_ = null));
      }
      return s;
    }
    function O(Q = !1) {
      const be = q?.adoptedStyleSheets,
        We = be?.length ?? 0;
      let st = We !== at.length;
      if (!Q && !st) {
        let vt = 0;
        for (; vt < We && be[vt] === at[vt];) vt++;
        if (vt === We) return !1;
        st = !0;
      }
      for (let index = 0; index < We; index++) at[index] = be[index];
      return ((at.length = We), st);
    }
    function n(Q = !1) {
      const be = q?.styleSheets,
        We = be?.length ?? 0;
      if (!Q && We === Z) return !1;
      Z = We;
      let st = 0,
        vt = !1;
      for (let index = 0; index < We; index++) {
        const Be = be[index];
        Be?.ownerNode?.hasAttribute?.(J) ||
          (Re[st] !== Be && (vt = !0), (Re[st++] = Be));
      }
      return (st !== Re.length && (vt = !0), (Re.length = st), vt);
    }
    function w(Q) {
      if (!Q) return !1;
      for (; Q.parentStyleSheet;) Q = Q.parentStyleSheet;
      const ownerNode = Q.ownerNode;
      if (ownerNode)
        return ownerNode.hasAttribute?.(J) || ownerNode.isConnected === !1
          ? !1
          : typeof ownerNode.getRootNode == "function"
            ? ownerNode.getRootNode() === q
            : ownerNode.ownerDocument === q;
      const We = q?.adoptedStyleSheets;
      for (let index = 0, vt = We?.length ?? 0; index < vt; index++)
        if (We[index] === Q) return !0;
      return !1;
    }
    function M(Q, be) {
      xe ||
        (Q === "document"
          ? be === q && ((xe = !0), (Te = !1))
          : Q === "declaration"
            ? (be === A || be === R || w(be.parentRule?.parentStyleSheet)) &&
              ((xe = !0), (Te = !1))
            : Q === "element"
              ? (be === l || be === d) && ((xe = !0), (Te = !1))
              : w(Q === "rule" ? be.parentStyleSheet : be) &&
                ((xe = !0), (Te = !1)));
    }
    function re(Q, be) {
      if (!Q) return "";
      try {
        return String(Q.getPropertyValue(be) || "").trim();
      } catch {
        return "";
      }
    }
    function he(Q = !1, be = !1) {
      if (
        (v?.takeRecords?.()?.length && n(!0),
        // A synchronous theme invalidation may run before root attribute
        // delivery. Never swallow a pending motion policy transition.
        a?.takeRecords?.()?.length && studio.policy(l?.getAttribute?.("data-claude-cse-motion-policy")),
        !be &&
          !xe &&
          Ke.size === 0 &&
          !u &&
          !o &&
          L === null &&
          Number.isNaN($e) &&
          Pe.size === 0)
      ) {
        i();
        return;
      }
      if (
        (G++,
        se.invalidations++,
        Q === !0 && se.externalInvalidations++,
        be === !0 && se.immediateInvalidations++,
        (s = null),
        (_ = null),
        (u = null),
        (t = null),
        (o = null),
        (y = null),
        (x = -1),
        (L = null),
        (xe = !1),
        ($e = NaN),
        (T = j()),
        i(),
        Ke.clear(),
        Pe.size === 1)
      )
        for (const We of Pe)
          try {
            We(G);
          } catch {}
      else if (Pe.size > 1)
        for (const We of [...Pe])
          try {
            We(G);
          } catch {}
    }
    function He() {
      if (a?.takeRecords) {
        const Q = a.takeRecords();
        if (Q && Q.length) {
          for (let index = 0; index < Q.length; index++)
            if (!ye.has(Q[index].attributeName)) return !0;
        }
      }
      if (v?.takeRecords) {
        const Q = v.takeRecords();
        if (Q && Q.length) {
          for (let index = 0; index < Q.length; index++)
            if (k(Q[index])) return (n(!0), !0);
        }
      }
      return !1;
    }
    function De() {
      if (!h) return;
      if (xe) {
        (tt(), n(!0), O(!0), (fe = N?.devicePixelRatio ?? 1), he(!0, !0));
        return;
      }
      if (
        (q?.documentElement ?? null) !== l ||
        (q?.body ?? null) !== d ||
        (q?.head ?? null) !== c
      ) {
        (tt(), n(!0), O(!0), (fe = N?.devicePixelRatio ?? 1), he(!0, !0));
        return;
      }
      if ((q?.styleSheets?.length ?? 0) !== Z && n(!1)) {
        he(!0, !0);
        return;
      }
      if (O(!1)) {
        he(!0, !0);
        return;
      }
      const We = N?.devicePixelRatio ?? 1;
      if (We !== fe) {
        ((fe = We), he(!0, !0));
        return;
      }
      if (
        (l?.className ?? "") !== de ||
        (d?.className ?? "") !== ne ||
        (l?.getAttribute?.("data-theme") ?? null) !== $ ||
        !!d?.hasAttribute?.("data-ds-dark-theme") !== ze
      ) {
        he(!0, !0);
        return;
      }
      if (!Te) {
        if (He()) {
          he(!0, !0);
          return;
        }
        Oe();
      }
      if (Ke.size === 0) return;
      const st = j();
      st - T < 2000 ||
        ((T = st),
        se.canaryChecks++,
        (s = null),
        (et = F()),
        et && ((Qe = !1), Ke.forEach(C), (et = null), Qe && he(!0, !1)));
    }
    function Ze(Q, be = "") {
      se.reads++;
      const We = Ke.get(Q);
      if (We !== void 0) return (se.hits++, We === "" ? be : We);
      const st = F(),
        vt = re(st, Q);
      return (Ke.set(Q, vt), vt === "" ? be : vt);
    }
    function customProperty(Q, be = "") {
      return (De(), Ze(Q, be));
    }
    function we(Q, be) {
      const We = Ze(Q);
      if (We === "") return be;
      if (Q.startsWith("--claude-motion-")) return cssMillis(We, be);
      const st = parseFloat(We);
      return Number.isFinite(st) ? st : be;
    }
    function number(Q, be) {
      return (De(), we(Q, be));
    }
    function Ne(Q = null) {
      try {
        if (
          q?.hidden ||
          q?.visibilityState === "hidden" ||
          X?.matches(REDUCE_MOTION_QUERY) ||
          (Q?.respectForcedColors && X?.matches(FORCED_COLORS_QUERY))
        )
          return 0;
        if (!Number.isNaN($e)) return (se.reads++, se.hits++, $e);
        const be = Ze("--motion"),
          We = be === "" ? 1 : Number(be);
        return (
          ($e = Number.isFinite(We) ? Math.max(0, Math.min(2, We)) : 1),
          $e
        );
      } catch {
        return Q?.fallback ?? 1;
      }
    }
    function motionScale(Q = null) {
      return (De(), Ne(Q));
    }
    function surfaceTiming() {
      De();
      const Q = Ne();
      return (
        u ||
          (u = {
            enter: we("--claude-motion-dialog-enter", 360),
            exit: we("--claude-motion-dialog-exit", 325),
            veil: we("--claude-motion-veil", 240),
            popupEnter: we("--claude-motion-popup-enter", 240),
            popupExit: we("--claude-motion-popup-exit", 215),
            easeOut: Ze("--e-out", "ease-out"),
            easeIn: Ze("--e-surface-return", "ease-in-out"),
          }),
        (!t || t.factor !== Q) &&
          (t = Object.freeze({
            factor: Q,
            ...u,
          })),
        t
      );
    }
    function pageTiming(Q = 3200) {
      De();
      const be = Ne();
      if (!o || x !== Q) {
        const We = Ze("--claude-page-exit-budget"),
          st = Number(We),
          vt = We && Number.isFinite(st) ? Math.max(0, Math.min(Q, st)) : Q;
        ((o = {
          ease: Ze("--e-surface-return", "ease-in-out"),
          exitEase: Ze("--e-page-exit", "ease-out"),
          tabEnter: we("--claude-motion-tab-enter", 270),
          tabExit: we("--claude-motion-tab-exit", 240),
          pageEnter: we("--claude-motion-page-enter", 310),
          pageExit: we("--claude-motion-page-exit", 275),
          budget: vt,
        }),
          (x = Q),
          (y = null));
      }
      return (
        (!y || y.scale !== be) &&
          (y = Object.freeze({
            scale: be,
            ...o,
          })),
        y
      );
    }
    function chromeTop() {
      if ((De(), L !== null)) return (se.reads++, se.hits++, L);
      const Q = q?.documentElement;
      return !Q ||
        !Q.hasAttribute("data-windows-titlebar") ||
        Q.hasAttribute("data-fullscreen")
        ? ((L = 0), 0)
        : ((L =
            we("--dsh-frame-chrome-top", 0) ||
            we("--dsh-windows-titlebar-height", 0) ||
            40),
          L);
    }
    const E = (Q) => {
      studio.policy(l?.getAttribute?.("data-claude-cse-motion-policy"));
      for (let index = 0; index < Q.length; index++)
        if (!ye.has(Q[index].attributeName)) {
          he(!0);
          return;
        }
    };
    function k(Q) {
      if (Q.type === "characterData") {
        const parentElement = Q.target.parentElement;
        return te(parentElement) === "style" && !parentElement.hasAttribute?.(J);
      }
      return Q.type === "attributes"
        ? V(Q.target) ||
            (Q.attributeName === "rel" &&
              te(Q.target) === "link" &&
              !Q.target.hasAttribute?.(J) &&
              D.test(Q.oldValue || ""))
        : Q.type === "childList"
          ? te(Q.target) === "style"
            ? !Q.target.hasAttribute?.(J)
            : f(Q.addedNodes) || f(Q.removedNodes)
          : !1;
    }
    const oe = (Q) => {
        for (let index = 0; index < Q.length; index++)
          if (k(Q[index])) {
            (n(!0), he(!0));
            return;
          }
      },
      pe = () => he(!1),
      ee = () => he(!0),
      Fe = (Q) => {
        te(Q.target) === "link" && V(Q.target) && (n(!0), he(!0));
      };
    function tt() {
      const Q = q?.documentElement ?? null,
        be = q?.head ?? null,
        We = q?.body ?? null,
        st = Q !== l || We !== d,
        vt = be !== c;
      if (st) {
        ((l = Q), (d = We), (A = Q?.style ?? null), (R = We?.style ?? null));
        try {
          (a?.disconnect(),
            Q &&
              a?.observe(Q, {
                attributes: !0,
              }),
            We &&
              a?.observe(We, {
                attributes: !0,
              }));
        } catch {}
      }
      if (vt) {
        c = be;
        try {
          (v?.disconnect(),
            be &&
              v?.observe(be, {
                childList: !0,
                subtree: !0,
                characterData: !0,
                attributes: !0,
                attributeOldValue: !0,
                attributeFilter: B,
              }));
        } catch {}
      }
      return st || vt;
    }
    function S() {
      if (typeof N?.matchMedia == "function")
        try {
          const Q = N.devicePixelRatio || 1,
            be = N.matchMedia(`(resolution: ${Q}dppx)`),
            We = () => {
              (W(), he(!0), h && S());
            };
          (typeof be?.addEventListener == "function"
            ? be.addEventListener("change", We)
            : be?.addListener?.(We),
            (b = {
              mql: be,
              onDpr: We,
            }));
        } catch {
          b = null;
        }
    }
    function W() {
      if (!b) return;
      const { mql: Q, onDpr } = b;
      b = null;
      try {
        typeof Q?.removeEventListener == "function"
          ? Q.removeEventListener("change", onDpr)
          : Q?.removeListener?.(onDpr);
      } catch {}
    }
    function start() {
      if (!h) {
        if (((h = !0), typeof N?.MutationObserver == "function")) {
          try {
            a = new N.MutationObserver(E);
          } catch {}
          try {
            v = new N.MutationObserver(oe);
          } catch {}
        }
        (tt(),
          n(!0),
          O(!0),
          (fe = N?.devicePixelRatio ?? 1),
          (r = q ? observeCssom(N, M) : null),
          he(!1),
          (z = X?.subscribe(REDUCE_MOTION_QUERY, pe) || null),
          (Y = X?.subscribe(FORCED_COLORS_QUERY, pe) || null),
          (H = X?.subscribe(DARK_SCHEME_QUERY, ee) || null),
          (K = X?.subscribe(MORE_CONTRAST_QUERY, ee) || null),
          S(),
          N?.addEventListener?.("resize", pe, {
            passive: !0,
          }),
          N?.addEventListener?.("claude-suite:prefs", pe),
          q?.addEventListener?.("visibilitychange", pe),
          q?.addEventListener?.("load", Fe, !0),
          q?.fonts?.addEventListener?.("loadingdone", ee));
      }
    }
    function dispose() {
      if (!h) {
        Pe.clear();
        return;
      }
      h = !1;
      try {
        a?.disconnect();
      } catch {}
      try {
        v?.disconnect();
      } catch {}
      ((a = null), (v = null), r?.(), (r = null));
      try {
        z?.();
      } catch {}
      try {
        Y?.();
      } catch {}
      try {
        H?.();
      } catch {}
      try {
        K?.();
      } catch {}
      ((z = Y = H = K = null),
        W(),
        N?.removeEventListener?.("resize", pe),
        N?.removeEventListener?.("claude-suite:prefs", pe),
        q?.removeEventListener?.("visibilitychange", pe),
        q?.removeEventListener?.("load", Fe, !0),
        q?.fonts?.removeEventListener?.("loadingdone", ee),
        (s = null),
        (_ = null),
        (u = null),
        (t = null),
        (o = null),
        (y = null),
        (x = -1),
        (L = null),
        (xe = !1),
        (Te = !1),
        ($e = NaN),
        (et = null),
        (Qe = !1),
        (de = ""),
        (ne = ""),
        ($ = null),
        (ze = !1),
        (Z = -1),
        (l = c = d = A = R = null),
        (at.length = 0),
        (Re.length = 0),
        (fe = -1),
        Ke.clear(),
        Pe.clear());
    }
    function onInvalidate(Q) {
      return (Pe.add(Q), () => Pe.delete(Q));
    }
    function snapshot() {
      return {
        revision: G,
        reads: se.reads,
        hits: se.hits,
        invalidations: se.invalidations,
        externalInvalidations: se.externalInvalidations,
        immediateInvalidations: se.immediateInvalidations,
        canaryChecks: se.canaryChecks,
        cachedProps: Ke.size,
      };
    }
    return {
      start,
      dispose,
      invalidate: () => he(!1),
      invalidateExternal: () => he(!0),
      onInvalidate,
      customProperty,
      number,
      motionScale,
      surfaceTiming,
      pageTiming,
      chromeTop,
      snapshot,
    };
  }
  return {
    createCssComputeCore,
  };
}
