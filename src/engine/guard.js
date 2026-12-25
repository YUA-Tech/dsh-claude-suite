export default function initGuard() {
  function createHostGuard(me = () => {}) {
    let ie = Object.create(null),
      ue = 0;
    function reset() {
      (ue++, (ie = Object.create(null)));
    }
    function boundary(J, m) {
      const D = ue;
      let te = !1;
      function trip(f) {
        if (!(te || D !== ue)) {
          ((te = !0), (ie[J] = (ie[J] || 0) + 1));
          try {
            m?.();
          } catch (error) {
            try {
              me(error);
            } catch {}
          }
          try {
            me(f);
          } catch {}
        }
      }
      function run(f, p) {
        if (te || D !== ue) return p;
        try {
          return f();
        } catch (error) {
          return (trip(error), p);
        }
      }
      return {
        run,
        trip,
        get failed() {
          return te || D !== ue;
        },
      };
    }
    return {
      boundary,
      reset,
      snapshot: () => ({
        ...ie,
      }),
    };
  }
  function probeCapability(me) {
    try {
      return !!me();
    } catch {
      return !1;
    }
  }
  return {
    createHostGuard,
    probeCapability,
  };
}
