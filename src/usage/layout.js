export default function initLayout() {
  const transformPattern = /^(?:transform(?:-.+)?|translate|scale|rotate|offset-.+)$/,
    layoutPattern =
      /^(?:[xyz]|position|display|(?:min-|max-)?(?:width|height|inline-size|block-size)|top|right|bottom|left|inset(?:-.+)?|margin(?:-.+)?|padding(?:-.+)?|flex(?:-.+)?|grid(?:-.+)?|(?:column-|row-)?gap)$/;
  function classifyProperty(J) {
    const m = J.replace(/[A-Z]/g, (D) => "-" + D.toLowerCase());
    return transformPattern.test(m)
      ? "transform"
      : m === "visibility" || layoutPattern.test(m)
        ? "layout"
        : null;
  }
  function classifyAnimation(J, m) {
    if (J.transitionProperty)
      return J.transitionProperty === "visibility"
        ? null
        : classifyProperty(J.transitionProperty);
    let D = null;
    for (const te of m.getKeyframes?.() ?? [])
      for (const I of Object.keys(te)) {
        const V = classifyProperty(I);
        if (V === "layout") return V;
        V && (D = V);
      }
    return D;
  }
  function readAnimations(J) {
    try {
      return J.getAnimations?.() ?? null;
    } catch {
      return null;
    }
  }
  function createUsageLayoutMotion(J, m = () => {}) {
    const D = new Map(),
      moving = new Set(),
      motionState = {
        moving,
        transformOnly: !1,
        revision: 0,
        settlement: 0,
      };
    let V = 0,
      f = 0;
    function p(s) {
      let h = D.get(s);
      return (h || D.set(s, (h = new Map())), h);
    }
    function N(s, h, a) {
      a.release?.();
      const v = D.get(s);
      (v.delete(h), v.size || D.delete(s), V++, f++);
    }
    function retain(s) {
      for (const [h, a] of D) if (!s.has(h)) for (const [v, r] of a) N(h, v, r);
    }
    function q(s, h) {
      const effect = h.effect,
        playState = h.playState,
        r = D.get(s)?.get(h),
        z =
          effect?.target === s && !effect.pseudoElement ? effect.getComputedTiming?.() : null,
        H =
          s.isConnected &&
          playState !== "idle" &&
          Number.isFinite(z?.endTime) &&
          !(playState === "finished" && z.progress == null)
            ? classifyAnimation(h, effect)
            : null;
      if (!H) return (r && N(s, h, r), !1);
      const K = Number.isFinite(z.localTime) ? z.localTime : null,
        b = Number.isFinite(z.progress) ? z.progress : null,
        u =
          z.progress === null ||
          (K !== null && (K < z.delay || K > z.delay + z.activeDuration));
      if (r) {
        const x = playState === "paused" && (r.localTime !== K || r.progress !== b);
        return (
          (r.kind !== H || r.effect !== effect || r.waiting !== u || x) &&
            (((u && !r.waiting) || x) && f++,
            Object.assign(r, {
              kind: H,
              effect,
              waiting: u,
              localTime: K,
              progress: b,
            }),
            V++),
          !0
        );
      }
      const t = p(s),
        o = {
          kind: H,
          animation: h,
          effect,
          play: playState,
          waiting: u,
          localTime: K,
          progress: b,
        };
      (t.set(h, o), V++, playState === "finished" && f++);
      const y = (x) => {
        D.get(s)?.get(h) === o &&
          ((x.type === "finish" && h.playState !== "finished") ||
            (x.type === "cancel" && h.playState !== "idle") ||
            (x.type === "remove" && h.replaceState === "persisted") ||
            (x.type !== "finish" ||
            h.effect?.getComputedTiming?.().progress == null
              ? N(s, h, o)
              : o.play !== "finished" && ((o.play = "finished"), V++, f++),
            m()));
      };
      if (
        typeof h.addEventListener == "function" &&
        typeof h.removeEventListener == "function"
      ) {
        for (const x of ["finish", "cancel", "remove"])
          h.addEventListener(x, y);
        o.release = () => {
          for (const x of ["finish", "cancel", "remove"])
            h.removeEventListener(x, y);
        };
      }
      return !0;
    }
    function seed(s) {
      for (const h of readAnimations(s) ?? []) q(s, h);
    }
    function discover(s, h) {
      const a = readAnimations(s);
      if (!a) {
        for (const r of h) seed(r);
        return;
      }
      const v = new Set();
      for (const r of a) {
        const z = r.effect?.target;
        h.has(z) && q(z, r) && v.add(r);
      }
      for (const [r, z] of D)
        for (const [Y, H] of z)
          H.play === "finished" &&
            H.animation &&
            !v.has(H.animation) &&
            N(r, Y, H);
    }
    function handle(s) {
      if (s.pseudoElement) return !1;
      const target = s.target,
        type = s.type;
      if (type.startsWith("animation"))
        return (type === "animationstart" && seed(target), D.has(target));
      const v = s.propertyName ?? "",
        r = classifyProperty(v);
      if (!r) return !1;
      if (v === "visibility" || type === "transitionrun") return !0;
      if (type === "transitionstart") {
        const z = readAnimations(target)?.find(
          (Y) => Y.transitionProperty === v && Y.playState === "running",
        );
        (!z || !q(target, z)) &&
          (p(target).set(v, {
            kind: r,
            expires: J() + 5e3,
          }),
          V++);
      } else {
        const z = D.get(target)?.get(v);
        z && N(target, v, z);
      }
      return !0;
    }
    return {
      handle,
      retain,
      seed,
      discover,
      read() {
        moving.clear();
        let s = !0;
        const h = D.size ? J() : 0;
        for (const [a, v] of D)
          for (const [r, z] of v) {
            const { animation } = z,
              H = animation?.playState ?? (z.expires > h ? "running" : "idle");
            if (
              !a.isConnected ||
              H === "idle" ||
              (animation && animation.effect?.target !== a) ||
              (H === "finished" &&
                z.play !== "finished" &&
                animation?.effect?.getComputedTiming?.().progress == null)
            ) {
              N(a, r, z);
              continue;
            }
            (z.play !== H && ((z.play = H), V++, H === "finished" && f++),
              !(H !== "running" || z.waiting) &&
                (moving.add(a), z.kind !== "transform" && (s = !1)));
          }
        return (
          (motionState.transformOnly = moving.size > 0 && s),
          (motionState.revision = V),
          (motionState.settlement = f),
          motionState
        );
      },
      clear() {
        for (const [s, h] of D) for (const [a, v] of h) N(s, a, v);
      },
    };
  }
  return {
    createUsageLayoutMotion,
  };
}
