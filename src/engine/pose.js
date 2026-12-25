export default function initPose(commonModule) {
  const { hasOwn, lastOf } = commonModule,
    bezierPresets = Object.freeze({
      ease: [0.25, 0.1, 0.25, 1],
      "ease-in": [0.42, 0, 1, 1],
      "ease-out": [0, 0, 0.58, 1],
      "ease-in-out": [0.42, 0, 0.58, 1],
    }),
    bezierPattern = /^cubic-bezier\(\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*([^)]+)\)$/,
    bezierArgsPattern = /^cubic-bezier\(([^)]+)\)$/,
    transformPattern =
      /^translate\(\s*(-?(?:\d+(?:\.\d+)?|\.\d+))(?:px)?\s*,\s*(-?(?:\d+(?:\.\d+)?|\.\d+))(?:px)?\s*\)$/,
    translatePattern =
      /^(-?(?:\d+(?:\.\d+)?|\.\d+))(?:px)?(?:\s+(-?(?:\d+(?:\.\d+)?|\.\d+))(?:px)?)?$/,
    ZERO_TRANSLATE_RE = /^0(?:px)?$/,
    Y_TRANSLATE_RE = /^0(?:px)?\s+(-?(?:\d+(?:\.\d+)?|\.\d+))(?:px)?$/,
    POSE_BOUNDS = Object.freeze({
      x: [-4096, 4096, 32, 2.5],
      y: [-4096, 4096, 32, 2.5],
      sx: [0.005, 8, 0.08, 0.012],
      sy: [0.005, 8, 0.08, 0.012],
      scale: [0.005, 8, 0.08, 0.012],
      opacity: [0, 1, 0.08, 0.035],
    });
  function bezierValue(s, h, a) {
    const v = 1 - s;
    return 3 * v * v * s * h + 3 * v * s * s * a + s * s * s;
  }
  function bezierDerivative(s, h, a) {
    const v = 1 - s;
    return 3 * v * v * h + 6 * v * s * (a - h) + 3 * s * s * (1 - a);
  }
  function motionSlope(easing, progress) {
    if (!Number.isFinite(progress) || progress < 0 || progress >= 1) return null;
    if (easing === "linear") return 1;
    let points = null;
    if (hasOwn(bezierPresets, easing)) points = bezierPresets[easing];
    else if (typeof easing == "string") {
      const o = bezierPattern.exec(easing);
      o && (points = [Number(o[1]), Number(o[2]), Number(o[3]), Number(o[4])]);
    }
    if (
      !points ||
      !Number.isFinite(points[0]) ||
      !Number.isFinite(points[1]) ||
      !Number.isFinite(points[2]) ||
      !Number.isFinite(points[3]) ||
      points[0] < 0 ||
      points[0] > 1 ||
      points[2] < 0 ||
      points[2] > 1
    )
      return null;
    const x1 = points[0],
      y1 = points[1],
      x2 = points[2],
      y2 = points[3];
    let lower = 0,
      upper = 1,
      parameter = progress;
    for (let index = 0; index < 6; index++) {
      const y = bezierValue(parameter, x1, x2) - progress;
      if (Math.abs(y) < 1e-7) break;
      y < 0 ? (lower = parameter) : (upper = parameter);
      const x = bezierDerivative(parameter, x1, x2);
      if (x > 1e-6) {
        const L = parameter - y / x;
        if (L > lower && L < upper) {
          parameter = L;
          continue;
        }
      }
      parameter = (lower + upper) * 0.5;
    }
    if (Math.abs(bezierValue(parameter, x1, x2) - progress) >= 1e-7) {
      for (let index = 0; index < 20; index++) {
        const y = (lower + upper) * 0.5;
        bezierValue(y, x1, x2) < progress ? (lower = y) : (upper = y);
      }
      parameter = (lower + upper) * 0.5;
    }
    const u = bezierDerivative(parameter, x1, x2),
      t = bezierDerivative(parameter, y1, y2);
    return u > 1e-7 && Number.isFinite(t / u) ? t / u : null;
  }
  function motionVector(cssValue, property) {
    if (typeof cssValue != "string") return null;
    if (property === "transform") {
      if (cssValue === "none") return [0, 0];
      const v = transformPattern.exec(cssValue);
      return v ? [Number(v[1]), Number(v[2])] : null;
    }
    if (property !== "translate") return null;
    if (cssValue === "none") return [0, 0];
    const a = translatePattern.exec(cssValue);
    return a ? [Number(a[1]), Number(a[2] || 0)] : null;
  }
  function trackVelocity(animation, target, a) {
    try {
      const effect = animation.effect,
        timing = effect.getTiming(),
        computedTiming = effect.getComputedTiming();
      if (
        effect.target !== target ||
        effect.pseudoElement ||
        animation.playState !== "running" ||
        animation.playbackRate !== 1 ||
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
        return null;
      const keyframes = effect.getKeyframes(),
        H = lastOf(keyframes);
      if (
        keyframes.length < 2 ||
        keyframes.length > 49 ||
        keyframes[0].computedOffset !== 0 ||
        H.computedOffset !== 1 ||
        keyframes.some(
          (A) =>
            A.easing !== "linear" ||
            (A.composite !== "auto" && A.composite !== "replace"),
        )
      )
        return null;
      const K = computedTiming.localTime / timing.duration;
      if (keyframes.length > 2 && timing.easing !== "linear") return null;
      const b = motionSlope(timing.easing, K);
      if (b === null) return null;
      let u = 1;
      for (; u < keyframes.length - 1 && keyframes[u].computedOffset <= K;) u++;
      const t = keyframes[u - 1],
        o = keyframes[u],
        y = o.computedOffset - t.computedOffset,
        x = motionVector(t[a], a),
        L = motionVector(o[a], a);
      if (!x || !L || !(y > 0)) return null;
      const l = b / (y * timing.duration),
        c = (L[0] - x[0]) * l,
        d = (L[1] - x[1]) * l;
      return Number.isFinite(c) && Number.isFinite(d) ? [c, d] : null;
    } catch {
      return null;
    }
  }
  function sampleTrackOffset(animation, target, a) {
    try {
      const v = animation?.effect;
      if (!v || v.target !== target || v.pseudoElement || animation.playState !== "running")
        return null;
      const keyframes = v.getKeyframes(),
        z = lastOf(keyframes);
      if (keyframes.length < 2 || keyframes[0].computedOffset !== 0 || z.computedOffset !== 1)
        return null;
      const progress = v.getComputedTiming().progress;
      if (!Number.isFinite(progress)) return null;
      const H = Math.max(0, Math.min(1, progress));
      let K = 1;
      for (; K < keyframes.length - 1 && keyframes[K].computedOffset <= H;) K++;
      const b = keyframes[K - 1],
        u = keyframes[K],
        t = u.computedOffset - b.computedOffset,
        o = motionVector(b[a], a),
        y = motionVector(u[a], a);
      if (!o || !y || !(t > 0)) return null;
      const x = (H - b.computedOffset) / t;
      return [o[0] + (y[0] - o[0]) * x, o[1] + (y[1] - o[1]) * x];
    } catch {
      return null;
    }
  }
  function springTrack(s, h, a, v, r = 24) {
    if (
      !Array.isArray(s) ||
      !Array.isArray(h) ||
      s.length !== 2 ||
      h.length !== 2 ||
      !Number.isFinite(s[0]) ||
      !Number.isFinite(s[1]) ||
      !Number.isFinite(h[0]) ||
      !Number.isFinite(h[1]) ||
      (v !== "transform" && v !== "translate") ||
      !Number.isFinite(a) ||
      a < 45 ||
      a > 700 ||
      Math.hypot(s[0], s[1]) > 240 ||
      Math.hypot(h[0], h[1]) > 2.5
    )
      return null;
    const z = Math.max(8, Math.min(32, Math.floor(r) || 24)),
      Y = 10 / a,
      H = v === "translate",
      K = (x, L) => {
        const l = Math.abs(x) < 1e-8 ? 0 : +x.toFixed(6),
          c = Math.abs(L) < 1e-8 ? 0 : +L.toFixed(6);
        return H ? `${l}px ${c}px` : `translate(${l}px, ${c}px)`;
      },
      b = Math.min(0, s[0]) - 24,
      u = Math.max(0, s[0]) + 24,
      t = Math.min(0, s[1]) - 24,
      o = Math.max(0, s[1]) + 24,
      y = [
        {
          [v]: K(s[0], s[1]),
          offset: 0,
        },
      ];
    for (let index = 0; index < z; index++) {
      const L = index === 0 ? Math.min(1, a / z / 2) : (a * index) / z,
        l = Math.exp(-Y * L),
        c = (s[0] + (h[0] + Y * s[0]) * L) * l,
        d = (s[1] + (h[1] + Y * s[1]) * L) * l;
      if (c < b || c > u || d < t || d > o) return null;
      y.push({
        [v]: K(c, d),
        offset: L / a,
      });
    }
    return (
      y.push({
        [v]: K(0, 0),
        offset: 1,
      }),
      {
        frames: y,
        timing: {
          duration: a,
          easing: "linear",
        },
      }
    );
  }
  function makePoseTrack(initialPose, targetPose, duration, easing, velocity = null, sampleCount = 24) {
    const properties = Object.keys(initialPose),
      H = {
        poses: [initialPose, targetPose],
        offsets: [0, 1],
        timing: {
          duration,
          easing,
        },
        physical: !1,
      };
    if (
      !velocity ||
      !properties.length ||
      properties.length > 5 ||
      Object.keys(targetPose).length !== properties.length ||
      !Number.isFinite(duration) ||
      duration < 45 ||
      duration > 700
    )
      return H;
    for (const o of properties) {
      const y = POSE_BOUNDS[o];
      if (
        !y ||
        !Number.isFinite(initialPose[o]) ||
        !Number.isFinite(targetPose[o]) ||
        !Number.isFinite(velocity[o]) ||
        Math.abs(velocity[o]) > y[3] ||
        initialPose[o] < y[0] ||
        initialPose[o] > y[1] ||
        targetPose[o] < y[0] ||
        targetPose[o] > y[1]
      )
        return H;
    }
    const K = Math.max(8, Math.min(32, Math.floor(sampleCount) || 24)),
      b = 10 / duration,
      u = [0, Math.min(1, duration / K / 2) / duration];
    for (let o = 1; o < K; o++) u.push(o / K);
    u.push(1);
    const t = [initialPose];
    for (let o = 1; o < u.length - 1; o++) {
      const y = u[o] * duration,
        x = Math.exp(-b * y),
        L = {};
      for (const l of properties) {
        const c = POSE_BOUNDS[l],
          d = initialPose[l],
          A = targetPose[l],
          R = d - A,
          Z = A + (R + (velocity[l] + b * R) * y) * x;
        if (
          !Number.isFinite(Z) ||
          Z < Math.min(d, A) - c[2] ||
          Z > Math.max(d, A) + c[2]
        )
          return H;
        L[l] = Math.max(c[0], Math.min(c[1], Z));
      }
      t.push(L);
    }
    return (
      t.push(targetPose),
      {
        poses: t,
        offsets: u,
        timing: {
          duration,
          easing: "linear",
        },
        physical: !0,
      }
    );
  }
  function equivalentPoseEasing(s, h) {
    if (s === h) return !0;
    if (typeof s != "string" || typeof h != "string") return !1;
    const a = (z) => bezierArgsPattern.exec(z)?.[1].split(",").map(Number),
      v = a(s),
      r = a(h);
    return (
      v?.length === 4 &&
      r?.length === 4 &&
      v.every((z, Y) => Number.isFinite(z) && Math.abs(z - r[Y]) < 1e-7)
    );
  }
  function samplePoseTrack(track, animation) {
    if (!track) return null;
    const finalPose = lastOf(track.poses);
    if (!animation)
      return {
        pose: finalPose,
        velocity: null,
      };
    try {
      const effect = animation.effect,
        computedTiming = effect.getComputedTiming(),
        timing = effect.getTiming(),
        progress = computedTiming.progress;
      if (!Number.isFinite(progress))
        return {
          pose: animation.playState === "finished" ? finalPose : track.poses[0],
          velocity: null,
        };
      const H = Math.max(0, Math.min(1, progress));
      let K = 1;
      for (; K < track.offsets.length - 1 && track.offsets[K] <= H;) K++;
      const b = track.poses[K - 1],
        u = track.poses[K],
        t = track.offsets[K] - track.offsets[K - 1],
        o = (H - track.offsets[K - 1]) / t,
        y = {};
      for (const c in b) y[c] = b[c] + (u[c] - b[c]) * o;
      const x =
        animation.playState === "running" &&
        animation.playbackRate === 1 &&
        timing.duration > 0 &&
        computedTiming.localTime >= timing.delay &&
        timing.endDelay === 0 &&
        timing.iterations === 1 &&
        timing.iterationStart === 0 &&
        timing.direction === "normal" &&
        equivalentPoseEasing(timing.easing, track.timing.easing)
          ? motionSlope(timing.easing, (computedTiming.localTime - timing.delay) / timing.duration)
          : null;
      if (x === null || H >= 1)
        return {
          pose: y,
          velocity: null,
        };
      const L = x / (t * timing.duration),
        l = {};
      for (const c in b) l[c] = (u[c] - b[c]) * L;
      return {
        pose: y,
        velocity: l,
      };
    } catch {
      return {
        pose: finalPose,
        velocity: null,
      };
    }
  }
  function planSidebarMotion(s, h, a, v, r, z, Y, H = !1) {
    const entering = [],
      moves = [],
      offscreen = [],
      o = a.length || (h.length > 3 && v) ? Y(s) : null;
    if (h.length <= 3) entering.push(...h);
    else if (v)
      for (const y of h) {
        const x = Y(y);
        if (
          (x.bottom > o.top && x.top < o.bottom && entering.push(y),
          entering.length === 8)
        )
          break;
      }
    for (const [y, x] of a) {
      const L = r(y),
        l = L ? z(y) : 0,
        c = Y(y),
        d = x + l;
      Math.min(c.top - l, c.top - l + d) < o.bottom &&
      Math.max(c.bottom - l, c.bottom - l + d) > o.top
        ? moves.push(
            H
              ? {
                  item: y,
                  active: L,
                  from: d,
                  area: c.width * c.height,
                }
              : {
                  item: y,
                  active: L,
                  from: d,
                },
          )
        : offscreen.push({
            item: y,
            active: L,
          });
    }
    return {
      entering,
      moves,
      offscreen,
    };
  }
  return {
    motionSlope,
    motionVector,
    trackVelocity,
    sampleTrackOffset,
    springTrack,
    makePoseTrack,
    equivalentPoseEasing,
    samplePoseTrack,
    planSidebarMotion,
    ZERO_TRANSLATE_RE,
    Y_TRANSLATE_RE,
    POSE_BOUNDS,
  };
}
