import { createFramePressure } from "./framePressure.js";
export default function initMotion(
  studio,
  commonModule,
  poseModule,
  compositorModule,
  layersModule,
) {
  const { REDUCE_MOTION_QUERY } = commonModule,
    {
      Y_TRANSLATE_RE,
      ZERO_TRANSLATE_RE,
      makePoseTrack,
      motionSlope,
      springTrack,
      trackVelocity,
    } = poseModule,
    { compositorFrames } = compositorModule,
    { createLayerPool } = layersModule,
    replaceableFamilies = new Set([
      "sidebar-hover",
      "sidebar-flip",
      "sidebar-slide",
      "sidebar-icon",
    ]),
    policyAttribute = "data-claude-cse-motion-policy";
  function translateYValue(value) {
    const text = String(value);
    if (ZERO_TRANSLATE_RE.test(text)) return 0;
    const match = Y_TRANSLATE_RE.exec(text);
    return match ? Number(match[1]) : NaN;
  }
  function createMotionCore(env, getMode, media = null) {
    const pressureListeners = new Set();
    const activeAnimations = new Map();
    let channels = new WeakMap(),
      running = !1,
      epoch = 0,
      unsubscribeMedia = null,
      reduceQuery = null,
      metrics = {},
      familyCounts = {},
      peakActive = 0,
      pressureLevel = 0,
      appliedPolicy = null,
      policyRoot = null;
    const prefersReducedMotion = () => (media ? media.matches(REDUCE_MOTION_QUERY) : !!reduceQuery?.matches),
      blocked = () =>
        studio.suppressed() || prefersReducedMotion() || env.document?.hidden || env.document?.visibilityState === "hidden",
      layers = createLayerPool(env, () => {
        if (!running || blocked()) return 0;
        const i = getMode();
        return i === "off" || i === "performance"
          ? 0
          : i === "quality"
            ? 4
            : [2, 1, 0][pressureLevel];
      });
    function resetMetrics() {
      ((metrics = {
        started: 0,
        finished: 0,
        cancelled: 0,
        errors: 0,
        degraded: 0,
        skipped: 0,
        policySettled: 0,
        replaced: 0,
        pressureChanges: 0,
        blurTracksReduced: 0,
        velocityRetargets: 0,
        reversalRetargets: 0,
        springRetargets: 0,
        springReversals: 0,
        poseRetargets: 0,
      }),
        (familyCounts = {}),
        (peakActive = 0),
        (pressureLevel = 0));
    }
    resetMetrics();
    function releasePolicy() {
      if (appliedPolicy !== null && policyRoot?.getAttribute(policyAttribute) === appliedPolicy)
        policyRoot.removeAttribute(policyAttribute);
      policyRoot = appliedPolicy = null;
    }
    function syncPolicy() {
      const root = env.document?.documentElement;
      if (!running || !root) return;
      if (policyRoot && policyRoot !== root) releasePolicy();
      const mode = getMode();
      // Quiet tears down Studio listeners and CSS animations. Reserve it for
      // actual suppression. Both automatic budgets share one CSS state.
      const next = blocked() ? "quiet"
        : mode === "performance" || (mode === "auto" && pressureLevel > 0)
          ? "limited" : null;
      if (next === appliedPolicy && (next === null || root.hasAttribute(policyAttribute))) return;
      if (root.hasAttribute(policyAttribute) &&
          (appliedPolicy === null || root.getAttribute(policyAttribute) !== appliedPolicy)) {
        policyRoot = appliedPolicy = null;
        return;
      }
      if (next === null) releasePolicy();
      else {
        root.setAttribute(policyAttribute, next);
        appliedPolicy = next;
        policyRoot = root;
      }
      studio.policy(next);
    }
    const pressureMonitor = createFramePressure(env, level => {
      pressureLevel = level;
      metrics.pressureChanges++;
      layers.trim();
      syncPolicy();
      if (running) for (const listener of pressureListeners) {
        try { listener(level); } catch {}
      }
    });
    function modeChanged() {
      if (!running) return;
      if (getMode() !== "auto") pressureMonitor.reset(true);
      layers.trim();
      syncPolicy();
    }
    function sampleFrame(cost, interval, gap = 0) {
      if (running && getMode() === "auto" && !blocked()) pressureMonitor.sample(cost, interval, gap);
    }
    function cloneBudgetScale() {
      return getMode() === "auto" ? [1, 0.65, 0.35][pressureLevel] : 1;
    }
    function decorationLimit() {
      const i = getMode();
      return i === "off"
        ? 1 / 0
        : i === "quality"
          ? 48
          : i === "performance"
            ? 8
            : [24, 16, 8][pressureLevel];
    }
    function releaseAnimation(i, C, F) {
      if (activeAnimations.get(i) === C) {
        if ((activeAnimations.delete(i), C.releaseLayer?.(), C.channel)) {
          const O = channels.get(C.element);
          (O?.get(C.channel) === i && O.delete(C.channel),
            O?.size === 0 && channels.delete(C.element));
        }
        C.epoch === epoch && metrics[F]++;
      }
    }
    function refresh() {
      if ((syncPolicy(), !!blocked())) {
        layers.clear();
        if (activeAnimations.size)
          for (const [i, C] of [...activeAnimations])
          if (!(
            C.epoch !== epoch ||
            i.playState === "idle" ||
            i.playState === "finished"
          )) {
            try {
              i.finish();
            } catch {
              try {
                i.cancel();
              } catch {}
            }
            metrics.policySettled++;
          }
      }
    }
    function start() {
      (stop(), resetMetrics(), (running = !0));
      try {
        media
          ? (unsubscribeMedia = media.subscribe(REDUCE_MOTION_QUERY, refresh))
          : ((reduceQuery = env.matchMedia?.(REDUCE_MOTION_QUERY) ?? null),
            typeof reduceQuery?.addEventListener == "function"
              ? reduceQuery.addEventListener("change", refresh)
              : reduceQuery?.addListener?.(refresh));
      } catch {}
      (env.document?.addEventListener?.("visibilitychange", refresh), syncPolicy());
    }
    function stop() {
      ((running = !1), epoch++);
      const i = (n) => {
        try {
          n();
        } catch {}
      };
      pressureListeners.clear();
      (i(pressureMonitor.reset), i(releasePolicy), i(layers.clear));
      const C = unsubscribeMedia,
        F = reduceQuery;
      ((unsubscribeMedia = null),
        (reduceQuery = null),
        i(() => C?.()),
        i(() => {
          typeof F?.removeEventListener == "function"
            ? F.removeEventListener("change", refresh)
            : F?.removeListener?.(refresh);
        }),
        i(() =>
          env.document?.removeEventListener?.("visibilitychange", refresh),
        ));
      const O = [...activeAnimations.keys()];
      (activeAnimations.clear(), (channels = new WeakMap()));
      for (const n of O)
        try {
          n.cancel();
        } catch {}
    }
    function atCapacity(i = null) {
      const C = decorationLimit(),
        F = i && activeAnimations.has(i) ? 1 : 0;
      if (activeAnimations.size - F < C) return !1;
      for (const [n, w] of activeAnimations)
        n.playState === "idle"
          ? releaseAnimation(n, w, "cancelled")
          : n.playState === "finished" && releaseAnimation(n, w, "finished");
      const O = i && activeAnimations.has(i) ? 1 : 0;
      return activeAnimations.size - O >= C;
    }
    function allowDecoration(i = null) {
      return running && (blocked() || atCapacity(i)) ? (metrics.skipped++, !1) : !0;
    }
    function retargetDuration(i, C, F, O) {
      return !running ||
        getMode() === "off" ||
        !O ||
        !Number.isFinite(i) ||
        !Number.isFinite(C) ||
        !Number.isFinite(F) ||
        F <= 0
        ? i
        : i * Math.max(0.35, Math.min(1, Math.abs(C) / F));
    }
    function retargetFlip(i, C, F, O, n, w) {
      const M = retargetDuration(O, F, n, !!C),
        re = {
          duration: M,
          easing: w,
        };
      if (
        !running ||
        getMode() === "off" ||
        blocked() ||
        !Number.isFinite(F) ||
        Math.abs(F) < 1 ||
        !(M > 0)
      )
        return re;
      const he = activeAnimations.get(C);
      if (
        !he ||
        he.element !== i ||
        he.channel !== "sidebar-flip:claude-row-reorder"
      )
        return re;
      try {
        const effect = C.effect,
          timing = effect.getTiming(),
          computedTiming = effect.getComputedTiming();
        if (
          effect.target !== i ||
          effect.pseudoElement ||
          C.playState !== "running" ||
          C.playbackRate !== 1 ||
          timing.iterations !== 1 ||
          timing.iterationStart !== 0 ||
          timing.direction !== "normal" ||
          timing.delay !== 0 ||
          timing.endDelay !== 0 ||
          !(timing.duration > 0) ||
          !Number.isFinite(computedTiming.localTime) ||
          computedTiming.localTime < 0 ||
          computedTiming.localTime >= timing.duration
        )
          return re;
        const keyframes = effect.getKeyframes();
        if (
          keyframes.length !== 2 ||
          keyframes[0].computedOffset !== 0 ||
          keyframes[1].computedOffset !== 1 ||
          keyframes.some(
            (Ce) =>
              Ce.easing !== "linear" ||
              (Ce.composite !== "auto" && Ce.composite !== "replace"),
          )
        )
          return re;
        const we = translateYValue(keyframes[0].translate),
          Me = translateYValue(keyframes[1].translate);
        if (!Number.isFinite(we) || Me !== 0) return re;
        const Ne = motionSlope(timing.easing, computedTiming.localTime / timing.duration);
        if (Ne === null || Ne < 0) return re;
        const ut = ((((Me - we) * Ne) / timing.duration) * M) / -F;
        if (!Number.isFinite(ut)) return re;
        ut < 0 ? metrics.reversalRetargets++ : metrics.velocityRetargets++;
        const mt = Math.min(1, Math.max(0, ut * 0.25));
        return {
          duration: M,
          easing: `cubic-bezier(.25, ${mt.toFixed(6)}, .68, 1)`,
        };
      } catch {
        return re;
      }
    }
    function retargetTrack(i, C, F, O, n, w, M, re) {
      const he =
          re === "sidebar-flip"
            ? "claude-row-reorder"
            : re === "sidebar-hover"
              ? "claude-sidebar-hover-position"
              : null,
        He = () => ({
          frames:
            M === "translate"
              ? [
                  {
                    translate: `${F[0]}px ${F[1]}px`,
                  },
                  {
                    translate: "0 0",
                  },
                ]
              : [
                  {
                    transform: `translate(${F[0]}px,${F[1]}px)`,
                  },
                  {
                    transform: "none",
                  },
                ],
          timing:
            re === "sidebar-flip"
              ? retargetFlip(i, C, F[1], O, n, w)
              : {
                  duration: retargetDuration(O, Math.hypot(F[0], F[1]), n, !!C),
                  easing: w,
                },
        }),
        De = activeAnimations.get(C),
        Ze = getMode();
      if (
        !running ||
        blocked() ||
        !he ||
        Ze === "off" ||
        Ze === "performance" ||
        (Ze === "auto" && pressureLevel >= 2) ||
        De?.element !== i ||
        De.channel !== re + ":" + he
      )
        return He();
      const Ye = trackVelocity(C, i, M);
      if (!Ye) return He();
      const we = Math.max(90, Math.min(420, O * 1.15)),
        Me = springTrack(F, Ye, we, M, pressureLevel === 1 ? 12 : 24);
      return Me
        ? (metrics.springRetargets++,
          F[0] * Ye[0] + F[1] * Ye[1] > 0 && metrics.springReversals++,
          Me)
        : He();
    }
    function poseTransition(i, C, F, O, n) {
      const w = getMode(),
        M =
          running &&
          !blocked() &&
          w !== "off" &&
          w !== "performance" &&
          !(w === "auto" && pressureLevel >= 2),
        re = makePoseTrack(i, C, F, O, M ? n : null, pressureLevel === 1 ? 12 : 24);
      return (re.physical && metrics.poseRetargets++, re);
    }
    function layerHint(i, C, F) {
      return layers.eligible(i, C, F) ? F : 0;
    }
    function animate(i, C, F, O, n = !1) {
      if (!running) return i.animate(C, F);
      let w = F;
      const M = F?.cseLayerArea;
      if (M !== void 0) {
        const { cseLayerArea, ...ut } = F;
        w = ut;
      }
      (blocked() || (n && atCapacity())) &&
        ((w =
          typeof w == "number"
            ? 0
            : {
                ...w,
                duration: 0,
                delay: 0,
                endDelay: 0,
              }),
        metrics.degraded++);
      const re = getMode(),
        he =
          re !== "off" &&
          replaceableFamilies.has(O) &&
          typeof F?.id == "string" &&
          !F.pseudoElement
            ? O + ":" + F.id
            : null,
        He = he ? channels.get(i)?.get(he) : null;
      let De;
      const Ze = re === "performance" || (re === "auto" && pressureLevel >= 2),
        Ye = compositorFrames(C, O, Ze);
      try {
        ((De = i.animate(Ye, w)), Ye !== C && metrics.blurTracksReduced++);
      } catch (error) {
        throw (metrics.errors++, error);
      }
      const we =
          O === "sidebar-flip"
            ? "translate"
            : O === "sidebar-hover"
              ? "transform"
              : null,
        Me =
          he && we && M && !blocked() && w?.duration > 0
            ? layers.acquire(i, we, M)
            : null,
        Ne = {
          epoch: epoch,
          element: i,
          channel: he,
          releaseLayer: Me,
        };
      if ((activeAnimations.set(De, Ne), he)) {
        let Ue = channels.get(i);
        if (
          (Ue || channels.set(i, (Ue = new Map())), Ue.set(he, De), He && activeAnimations.has(He))
        ) {
          if (He.playState !== "idle" && He.playState !== "finished")
            try {
              (He.cancel(), metrics.replaced++);
            } catch {}
          He.playState === "idle" && releaseAnimation(He, activeAnimations.get(He), "cancelled");
        }
      }
      return (
        metrics.started++,
        (familyCounts[O] = (familyCounts[O] || 0) + 1),
        (peakActive = Math.max(peakActive, activeAnimations.size)),
        De.finished?.then?.(
          () => releaseAnimation(De, Ne, "finished"),
          () => releaseAnimation(De, Ne, "cancelled"),
        ),
        De
      );
    }
    function snapshot() {
      const i = decorationLimit();
      return {
        ...metrics,
        active: activeAnimations.size,
        peak: peakActive,
        families: {
          ...familyCounts,
        },
        pressure: pressureLevel,
        decorationCap: Number.isFinite(i) ? i : null,
        cssPolicy: appliedPolicy,
        layers: layers.snapshot(),
      };
    }
    return {
      start,
      stop,
      refresh,
      animate,
      allowDecoration,
      blocked,
      onPressure(fn) {
        pressureListeners.add(fn);
        return () => pressureListeners.delete(fn);
      },
      pressure: () => pressureLevel,
      snapshot,
      sampleFrame,
      modeChanged,
      retargetDuration,
      retargetFlip,
      retargetTrack,
      poseTransition,
      layerHint,
      cloneBudgetScale,
    };
  }
  return {
    createMotionCore,
  };
}
