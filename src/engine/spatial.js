export default function initSpatial(commonModule, poseModule) {
  const {
      FORCED_COLORS_QUERY,
      REDUCE_MOTION_QUERY,
    } = commonModule,
    { samplePoseTrack } = poseModule,
    ie = 16,
    REST_POSE = Object.freeze({
      x: 0,
      y: 0,
      sx: 1,
      sy: 1,
      opacity: 1,
    }),
    rectCenterX = (f) => f.left + f.width / 2,
    rectCenterY = (f) => f.top + f.height / 2;
  function rectsOverlap(f, p, N = 0) {
    if (!f || !p) return !1;
    const X = f.right ?? f.left + f.width,
      q = f.bottom ?? f.top + f.height,
      j = p.right ?? p.left + p.width,
      G = p.bottom ?? p.top + p.height;
    return f.left < j + N && X + N > p.left && f.top < G + N && q + N > p.top;
  }
  function clampToViewport(f, p, N, X, q, j, G = 8) {
    const _ = Math.max(G, q - N - G),
      s = Math.max(G, j - X - G);
    return {
      x: Math.max(G, Math.min(f, _)),
      y: Math.max(G, Math.min(p, s)),
    };
  }
  function projectRectPose(f, p, N = 0) {
    return !p || !f?.width || !f?.height
      ? {
          ...REST_POSE,
          sx: 0.97,
          sy: 0.97,
          opacity: 0,
        }
      : {
          x: rectCenterX(p) - rectCenterX(f),
          y: rectCenterY(p) - rectCenterY(f),
          sx: p.width / f.width,
          sy: p.height / f.height,
          opacity: N,
        };
  }
  function visualRectFromPose(f, p) {
    return {
      left: rectCenterX(f) + p.x - (f.width * p.sx) / 2,
      top: rectCenterY(f) + p.y - (f.height * p.sy) / 2,
      width: f.width * p.sx,
      height: f.height * p.sy,
    };
  }
  function transformPoseVelocity(f, p, N) {
    if (!f || !p?.width || !p?.height || !N?.width || !N?.height) return null;
    const X = {};
    return (
      Number.isFinite(f.x) && (X.x = f.x),
      Number.isFinite(f.y) && (X.y = f.y),
      Number.isFinite(f.sx) && (X.sx = f.sx * (p.width / N.width)),
      Number.isFinite(f.sy) && (X.sy = f.sy * (p.height / N.height)),
      Number.isFinite(f.opacity) && (X.opacity = f.opacity),
      X
    );
  }
  function createSpatialCore(f, p, N = null) {
    const X = f?.document,
      q = () => f?.performance?.now?.() ?? Date.now(),
      j = new Map(),
      G = new Map(),
      _ = new Map(),
      s = new WeakMap(),
      h = new Set(),
      a = new Set(),
      v = new Set(),
      r = new Set(),
      z = new Set(),
      scrollIdle = new Set(),
      Y = new Set();
    let H = !1,
      K = 0,
      b = 0,
      u = new Map(),
      t = null,
      o = null;
    const y = {
      anchorsRecorded: 0,
      handoffs: 0,
      collisionsAvoided: 0,
      layoutShifts: 0,
      settles: 0,
      sharedMorphs: 0,
      morphInterruptions: 0,
      scrollEvents: 0,
    };
    function rectOf(w) {
      if (
        !w?.isConnected ||
        typeof w.getClientRects != "function" ||
        !w.getClientRects().length
      )
        return null;
      const M = p?.geometry?.rect
          ? p.geometry.rect(w)
          : w.getBoundingClientRect(),
        re = p?.geometry?.viewport ? p.geometry.viewport() : null,
        he = re ? re.width : (f?.innerWidth ?? 0),
        He = re ? re.height : (f?.innerHeight ?? 0);
      return M.width > 0 &&
        M.height > 0 &&
        M.right > 0 &&
        M.bottom > 0 &&
        M.left < he &&
        M.top < He
        ? M
        : null;
    }
    function recordAnchor(w, M, re = null) {
      if (!w || !M || !(M.width > 0 && M.height > 0)) return !1;
      for (
        j.delete(w),
          j.set(w, {
            kind: w,
            rect: {
              left: M.left,
              top: M.top,
              right: M.right ?? M.left + M.width,
              bottom: M.bottom ?? M.top + M.height,
              width: M.width,
              height: M.height,
            },
            meta: re,
            at: q(),
          });
        j.size > ie;
      )
        j.delete(j.keys().next().value);
      return (y.anchorsRecorded++, !0);
    }
    function peekAnchor(w, M = 800) {
      const re = j.get(w);
      return re ? (q() - re.at > M ? (j.delete(w), null) : re) : null;
    }
    function consumeAnchor(w, M = 800) {
      const re = peekAnchor(w, M);
      return re ? (j.delete(w), y.handoffs++, re) : null;
    }
    function clearAnchors() {
      j.clear();
    }
    function morphElement(w, M, re, he, He = {}) {
      if (
        !w ||
        !M ||
        typeof M.animate != "function" ||
        !he?.width ||
        !he?.height
      )
        return null;
      const De = _.get(w);
      let Ze = re,
        Ye = null,
        we = He.fromOpacity ?? 0.86;
      if (De) {
        const W = samplePoseTrack(De.track, De.animation);
        (W?.pose &&
          De.toRect?.width &&
          De.toRect?.height &&
          ((Ze = visualRectFromPose(De.toRect, W.pose)),
          (Ye = transformPoseVelocity(W.velocity, De.toRect, he)),
          Number.isFinite(W.pose.opacity) && (we = W.pose.opacity),
          y.morphInterruptions++),
          De.cancel());
      }
      if (!Ze?.width || !Ze?.height) return null;
      const Me = He.maxDx ?? 240,
        Ne = He.maxDy ?? 240,
        Ue = projectRectPose(he, Ze, we);
      if (
        ((Ue.sx = Math.max(0.25, Math.min(4, Ue.sx))),
        (Ue.sy = Math.max(0.25, Math.min(4, Ue.sy))),
        Math.abs(Ue.x) > Me ||
          Math.abs(Ue.y) > Ne ||
          (Math.abs(Ue.x) < 0.5 &&
            Math.abs(Ue.y) < 0.5 &&
            Math.abs(Ue.sx - 1) < 0.015 &&
            Math.abs(Ue.sy - 1) < 0.015 &&
            !Ye) ||
          (p?.motion && !p.motion.allowDecoration(De?.animation || null)))
      )
        return null;
      const mt = He.duration ?? 195,
        Ce = He.easing || "cubic-bezier(.2,.8,.2,1)",
        E = He.family || "sidebar-icon",
        k = He.id || "claude-shared-morph",
        oe = p?.motion?.poseTransition
          ? p.motion.poseTransition(Ue, REST_POSE, mt, Ce, Ye)
          : {
              poses: [Ue, REST_POSE],
              offsets: [0, 1],
              timing: {
                duration: mt,
                easing: Ce,
              },
              physical: !1,
            },
        pe = oe.poses.map((W, ce) => ({
          transform: `translate3d(${W.x}px,${W.y}px,0) scale(${W.sx},${W.sy})`,
          opacity: W.opacity,
          offset: oe.offsets[ce],
        })),
        ee = M.style?.transformOrigin || "";
      M.style && (M.style.transformOrigin = "center center");
      let Fe;
      try {
        Fe = p?.motion?.animate
          ? p.motion.animate(
              M,
              pe,
              {
                id: k,
                ...oe.timing,
              },
              E,
            )
          : M.animate(pe, {
              id: k,
              ...oe.timing,
            });
      } catch {
        return (M.style && (M.style.transformOrigin = ee), null);
      }
      const tt = {
        key: w,
        element: M,
        toRect: {
          left: he.left,
          top: he.top,
          width: he.width,
          height: he.height,
        },
        track: oe,
        animation: Fe,
        cancel() {
          _.get(w) === tt && _.delete(w);
          try {
            Fe.cancel();
          } catch {}
          M.style &&
            M.style.transformOrigin === "center center" &&
            (M.style.transformOrigin = ee);
        },
      };
      (_.set(w, tt), y.sharedMorphs++);
      const S = () => {
        _.get(w) === tt &&
          (_.delete(w),
          M.style &&
            M.style.transformOrigin === "center center" &&
            (M.style.transformOrigin = ee));
      };
      return (Fe.finished?.then?.(S, S), tt);
    }
    function cancelAllMorphs() {
      for (const w of [..._.values()]) w.cancel();
      _.clear();
    }
    function registerRegion(w, M) {
      return !w || typeof M != "function"
        ? () => {}
        : (G.set(w, M),
          () => {
            G.get(w) === M && G.delete(w);
          });
    }
    function getRegions(w = null) {
      const M = [];
      for (const [re, he] of G) {
        if (re === w) continue;
        let He = null;
        try {
          He = he();
        } catch {}
        He &&
          He.width > 0 &&
          He.height > 0 &&
          M.push({
            id: re,
            rect: He,
          });
      }
      return M;
    }
    function avoidRegions(w, M = null, re = null, he = 8) {
      if (!w) return w;
      if (!G.size) return { ...w };
      const He = !re && p?.geometry?.viewport ? p.geometry.viewport() : null,
        De = re?.width ?? He?.width ?? f?.innerWidth ?? 0,
        Ze = re?.height ?? He?.height ?? f?.innerHeight ?? 0,
        Ye = {
          ...w,
        },
        regions = getRegions(M);
      if (!regions.length) return Ye;
      const ut = {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        width: Ye.width,
        height: Ye.height,
      };
      let Me = !1;
      for (let index = 0; index < regions.length; index++) {
        const rect = regions[index].rect;
        ut.left = Ye.x;
        ut.top = Ye.y;
        ut.right = Ye.x + Ye.width;
        ut.bottom = Ye.y + Ye.height;
        if (!rectsOverlap(ut, rect, 0)) continue;
        const mt = rect.bottom ?? rect.top + rect.height,
          Ce = rect.top;
        mt + Ye.height + he * 2 <= Ze
          ? ((Ye.y = mt + he), (Me = !0))
          : Ce - Ye.height - he >= he &&
            ((Ye.y = Ce - Ye.height - he), (Me = !0));
      }
      if (Me && De > 0 && Ze > 0) {
        const Ne = clampToViewport(Ye.x, Ye.y, Ye.width, Ye.height, De, Ze, he);
        ((Ye.x = Ne.x), (Ye.y = Ne.y), y.collisionsAvoided++);
      }
      return Ye;
    }
    function xe(w) {
      if (w?.idleTimer) {
        try {
          f?.clearTimeout?.(w.idleTimer);
        } catch {}
        w.idleTimer = 0;
      }
    }
    function scrollState(w, M = !1) {
      if (!w || typeof w != "object" || !("scrollTop" in w)) return null;
      let re = s.get(w);
      const he = p?.geometry?.scroll ? p.geometry.scroll(w) : null,
        He = he ? he.top : w.scrollTop;
      if (typeof He != "number") return null;
      const De = Math.max(0, He || 0),
        Ze = he ? he.height : Math.max(0, w.scrollHeight || 0),
        Ye = he ? he.clientHeight : Math.max(0, w.clientHeight || 0),
        we = Math.max(0, Ze - Ye - De),
        Me = q();
      if (!re)
        return (
          (re = {
            top: De,
            height: Ze,
            clientHeight: Ye,
            remaining: we,
            velocity: 0,
            at: Me,
            fast: !1,
            idleTimer: 0,
            userDetached: M ? we > 48 : we > 96,
          }),
          s.set(w, re),
          re
        );
      const Ne = Me - re.at,
        Ue = De - re.top;
      if (Ne > 0 && Ne < 250) {
        const ut = Ue / Ne;
        re.velocity = re.velocity * 0.45 + ut * 0.55;
      } else Ne >= 250 && (re.velocity = 0);
      return (
        (Ue < -2 && we > 72) || (M && we > 48)
          ? (re.userDetached = !0)
          : we <= 42 && (re.userDetached = !1),
        Math.abs(re.velocity) > 1.6 &&
          ((re.fast = !0),
          v.add(w),
          xe(re),
          typeof f?.setTimeout == "function" &&
            (re.idleTimer = f.setTimeout(() => {
              re.idleTimer = 0;
              re.fast = false;
              re.velocity = 0;
              v.delete(w);
              for (const fn of scrollIdle) {
                try { fn(w); } catch {}
              }
            }, 140))),
        (re.top = De),
        (re.height = Ze),
        (re.clientHeight = Ye),
        (re.remaining = we),
        (re.at = Me),
        re
      );
    }
    function resetScrollFollow(w) {
      const M = w ? s.get(w) : null;
      M && ((M.userDetached = !1), (M.remaining = 0));
    }
    function et() {
      b || (p?.enabled?.() ? (b = p.schedule(Qe, "read")) : Qe());
    }
    function Qe() {
      if (((b = 0), !h.size && !a.size)) return;
      if (!Y.size) {
        for (const re of h) re.isConnected && scrollState(re, a.has(re));
        for (const re of a) !h.has(re) && re.isConnected && scrollState(re, !0);
        h.clear();
        a.clear();
        return;
      }
      const w = new Map();
      for (const re of h) {
        if (!re.isConnected) continue;
        const he = scrollState(re, a.has(re));
        he && w.set(re, he);
      }
      for (const re of a)
        if (!w.has(re) && re.isConnected) {
          const he = scrollState(re, !0);
          he && w.set(re, he);
        }
      if ((h.clear(), a.clear(), !w.size)) return;
      const listeners = Y.size === 1 ? null : [...Y];
      const M = () => {
        for (const [re, he] of w)
          for (const He of listeners || Y)
            try {
              He(re, he);
            } catch {}
      };
      p?.geometry?.measure ? p.geometry.measure(M) : M();
    }
    const de = (w) => {
        y.scrollEvents++;
        const M = w?.target;
        if (M && M.nodeType === 1) {
          if ((h.add(M), h.size > 32)) {
            const value = h.values().next().value;
            h.delete(value);
          }
          et();
        }
      },
      ne = (w) => {
        if (!(w?.deltaY < -2)) return;
        const re = (
          w.target?.nodeType === 1 ? w.target : w.target?.parentElement
        )?.closest?.("[data-conversation-scroll]");
        re && (a.add(re), et());
      };
    function onScroll(w) {
      return (Y.add(w), () => Y.delete(w));
    }
    function isScrollingFast(w = null) {
      return w ? v.has(w) : v.size > 0;
    }
    function at() {
      if (((K = 0), !u.size)) return;
      const w = [...u.values()];
      u.clear();
      for (const M of [...r])
        try {
          M(w);
        } catch {}
    }
    function notifyLayoutShift(w, M = null) {
      if (w) {
        if (
          (y.layoutShifts++,
          u.set(w, {
            source: w,
            detail: M,
            at: q(),
          }),
          !r.size)
        ) {
          u.clear();
          return;
        }
        p?.enabled?.() ? K || (K = p.schedule(at, "read")) : at();
      }
    }
    function onLayoutShift(w) {
      return (r.add(w), () => r.delete(w));
    }
    function settle(w = "manual") {
      (y.settles++, j.clear(), cancelAllMorphs());
      for (const M of [...z])
        try {
          M(w);
        } catch {}
    }
    function onSettle(w) {
      return (z.add(w), () => z.delete(w));
    }
    const ke = () => {
        (settle("resize"), notifyLayoutShift("viewport"));
      },
      Oe = () => settle("visibility"),
      i = () => settle("reduced-motion"),
      C = () => settle("forced-colors");
    function start() {
      H ||
        ((H = !0),
        f?.addEventListener?.("resize", ke, {
          passive: !0,
        }),
        X?.addEventListener?.("visibilitychange", Oe),
        X?.addEventListener?.("scroll", de, {
          capture: !0,
          passive: !0,
        }),
        X?.addEventListener?.("wheel", ne, {
          capture: !0,
          passive: !0,
        }),
        (t = N?.subscribe(REDUCE_MOTION_QUERY, i) || null),
        (o = N?.subscribe(FORCED_COLORS_QUERY, C) || null));
    }
    function dispose() {
      if (((H = !1), K)) {
        try {
          p?.cancel?.(K);
        } catch {}
        K = 0;
      }
      if (b) {
        try {
          p?.cancel?.(b);
        } catch {}
        b = 0;
      }
      for (const w of v) {
        const M = s.get(w);
        (xe(M), M && (M.fast = !1));
      }
      (v.clear(),
        h.clear(),
        a.clear(),
        u.clear(),
        cancelAllMorphs(),
        f?.removeEventListener?.("resize", ke),
        X?.removeEventListener?.("visibilitychange", Oe),
        X?.removeEventListener?.("scroll", de, !0),
        X?.removeEventListener?.("wheel", ne, !0));
      try {
        t?.();
      } catch {}
      try {
        o?.();
      } catch {}
      ((t = null),
        (o = null),
        j.clear(),
        G.clear(),
        r.clear(),
        z.clear(),
        scrollIdle.clear(),
        Y.clear());
    }
    function snapshot() {
      return {
        activeRegions: G.size,
        pendingAnchors: j.size,
        activeMorphs: _.size,
        scrollingFast: v.size > 0,
        fastScrollers: v.size,
        anchorsRecorded: y.anchorsRecorded,
        handoffs: y.handoffs,
        collisionsAvoided: y.collisionsAvoided,
        layoutShifts: y.layoutShifts,
        settles: y.settles,
        sharedMorphs: y.sharedMorphs,
        morphInterruptions: y.morphInterruptions,
        scrollEvents: y.scrollEvents,
      };
    }
    return {
      start,
      dispose,
      rectOf,
      recordAnchor,
      peekAnchor,
      consumeAnchor,
      clearAnchors,
      morphElement,
      cancelAllMorphs,
      registerRegion,
      getRegions,
      avoidRegions,
      scrollState,
      resetScrollFollow,
      onScroll,
      onScrollIdle(fn) {
        scrollIdle.add(fn);
        return () => scrollIdle.delete(fn);
      },
      isScrollingFast,
      notifyLayoutShift,
      onLayoutShift,
      settle,
      onSettle,
      snapshot,
    };
  }
  return {
    rectsOverlap,
    clampToViewport,
    projectRectPose,
    visualRectFromPose,
    transformPoseVelocity,
    createSpatialCore,
    REST_POSE,
    rectCenterX,
    rectCenterY,
  };
}
