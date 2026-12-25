export default function initLayers() {
  const U = new Set(["transform", "translate"]),
    Le = "will-change",
    me = 4e5;
  function createLayerPool(ue, ye) {
    const B = new Map();
    let J = 0;
    function m(f) {
      if (!(!f || B.get(f.el) !== f)) {
        (B.delete(f.el), (J -= f.pixels));
        try {
          f.el.style.getPropertyValue(Le) === f.property &&
            !f.el.style.getPropertyPriority(Le) &&
            f.el.style.removeProperty(Le);
        } catch {}
      }
    }
    function trim() {
      const f = ye();
      for (; B.size > f;) m(B.values().next().value);
    }
    function eligible(f, p, N) {
      if (!U.has(p) || !Number.isFinite(N) || N <= 0 || ye() <= 0 || !f?.style)
        return !1;
      const X = B.get(f);
      if (X)
        return (
          X.property === p &&
          f.style.getPropertyValue(Le) === p &&
          !f.style.getPropertyPriority(Le)
        );
      if (B.size >= ye() || f.style.getPropertyValue(Le)) return !1;
      try {
        return ue.getComputedStyle?.(f).willChange === "auto";
      } catch {
        return !1;
      }
    }
    function acquire(f, p, N) {
      if (!Number.isFinite(N) || N <= 0 || !U.has(p) || ye() <= 0 || !f?.style)
        return null;
      const X = Math.max(1, Math.min(4, Number(ue.devicePixelRatio) || 1)),
        q = Math.ceil(N * X * X);
      if (q > me) return null;
      let j = B.get(f);
      if (j) {
        if (
          j.property !== p ||
          f.style.getPropertyValue(Le) !== p ||
          f.style.getPropertyPriority(Le) ||
          J - j.pixels + q > me
        )
          return null;
        ((J += q - j.pixels), (j.pixels = q));
      } else {
        if (B.size >= ye() || J + q > me || f.style.getPropertyValue(Le))
          return null;
        try {
          f.style.setProperty(Le, p);
        } catch {
          return null;
        }
        if (f.style.getPropertyValue(Le) !== p) return null;
        ((j = {
          el: f,
          property: p,
          pixels: q,
          refs: 0,
        }),
          B.set(f, j),
          (J += q));
      }
      j.refs++;
      let G = !1;
      return () => {
        G || ((G = !0), --j.refs === 0 && m(j));
      };
    }
    function clear() {
      for (const f of [...B.values()]) m(f);
    }
    return {
      eligible,
      acquire,
      trim,
      clear,
      snapshot: () => ({
        active: B.size,
        estimatedPixels: J,
        cap: ye(),
      }),
    };
  }
  return {
    createLayerPool,
  };
}
