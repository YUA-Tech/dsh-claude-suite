export default function initGeometry() {
  function createGeometryCore(enabled, env = null) {
    let reads = 0,
      hits = 0,
      scrollReads = 0,
      scrollHits = 0,
      viewportReads = 0,
      viewportHits = 0,
      frameSnapshots = 0,
      invalidations = 0,
      open = !1,
      bounds = null,
      scrolls = null,
      screen = null,
      version = 0,
      measureDepth = 0;
    function beginFrame() {
      enabled() &&
        ((open = !0),
        (bounds = null),
        (scrolls = null),
        (screen = null),
        frameSnapshots++);
    }
    function endFrame() {
      ((open = !1), (bounds = null), (scrolls = null), (screen = null));
    }
    function invalidate() {
      (version++,
        !(!open && measureDepth === 0) &&
          (invalidations++, open && endFrame()));
    }
    function rect(element) {
      const cached = open && bounds?.get(element);
      if (cached) return (hits++, cached);
      const box = element.getBoundingClientRect();
      return (reads++, open && (bounds ??= new WeakMap()).set(element, box), box);
    }
    function scroll(element) {
      const cached = open && scrolls?.get(element);
      if (cached) return (scrollHits++, cached);
      const metrics = {
        top: Math.max(0, element.scrollTop || 0),
        left: Math.max(0, element.scrollLeft || 0),
        height: Math.max(0, element.scrollHeight || 0),
        width: Math.max(0, element.scrollWidth || 0),
        clientHeight: Math.max(0, element.clientHeight || 0),
        clientWidth: Math.max(0, element.clientWidth || 0),
      };
      return (
        scrollReads++,
        open && (scrolls ??= new WeakMap()).set(element, metrics),
        metrics
      );
    }
    function viewport() {
      if (open && screen) return (viewportHits++, screen);
      const dimensions = {
        width: env?.innerWidth ?? 0,
        height: env?.innerHeight ?? 0,
        dpr: env?.devicePixelRatio ?? 1,
      };
      return (viewportReads++, open && (screen = dimensions), dimensions);
    }
    function measure(callback) {
      if (open) return callback(rect);
      let cache = null,
        generation = version,
        active = !0;
      measureDepth++;
      const measureRect = (K) => {
        if (active && generation !== version) {
          cache = null;
          generation = version;
        }
        if (active && cache?.has(K)) return (hits++, cache.get(K));
        const b = K.getBoundingClientRect();
        if (active && enabled()) {
          cache ??= new WeakMap();
          cache.set(K, b);
        }
        return (reads++, b);
      };
      try {
        return callback(measureRect);
      } finally {
        ((active = !1), (measureDepth = Math.max(0, measureDepth - 1)));
      }
    }
    return {
      beginFrame,
      endFrame,
      invalidate,
      isOpen: () => open,
      rect,
      scroll,
      viewport,
      measure,
      reset() {
        (endFrame(),
          (reads = 0),
          (hits = 0),
          (scrollReads = 0),
          (scrollHits = 0),
          (viewportReads = 0),
          (viewportHits = 0),
          (frameSnapshots = 0),
          (invalidations = 0));
      },
      snapshot() {
        return {
          reads: reads,
          hits: hits,
          scrollReads: scrollReads,
          scrollHits: scrollHits,
          viewportReads: viewportReads,
          viewportHits: viewportHits,
          frameSnapshots: frameSnapshots,
          invalidations: invalidations,
        };
      },
    };
  }
  return {
    createGeometryCore,
  };
}
