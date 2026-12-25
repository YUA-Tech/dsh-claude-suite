import { safeCloneNode } from './clonePolicy.js';
import { MUTATION_CHILD, MUTATION_ATTR, MUTATION_CHAR, MUTATION_ALL, listenerMask, createDispatcher } from './mutations.js';

export default function initCse(
  geometryModule,
  guardModule,
  motionModule,
  resourcesModule,
  styleModule,
  version,
) {
  const { createGeometryCore } = geometryModule,
    { createHostGuard, probeCapability } =
      guardModule,
    { createMotionCore } = motionModule,
    { createResourceCore } = resourcesModule,
    { createStyleCore } = styleModule,
    I = new Set(["auto", "quality", "performance", "off"]),
    V = new Set([
      "layoutMeasured",
      "layoutApplied",
      "layoutInvalidated",
      "layoutErrors",
      "layoutIndexBuilds",
      "layoutIndexHits",
      "layoutScopeBuilds",
      "layoutScopeHits",
    ]);
  // Fractions of the measured frame interval. Only background work is
  // budgeted. User-facing reads, pipeline commits and mixed work run first.
  const quality = { share: 0.40, cutoff: 0.75, wait: 2 };
  const economy = { share: 0.18, cutoff: 0.50, wait: 5 };
  const adaptive = [
    { share: 0.35, cutoff: 0.65, wait: 3 },
    { share: 0.25, cutoff: 0.57, wait: 4 },
    economy,
  ];
  function createCse(r, z = null) {
    const Y = () => r.performance.now(),
      H = (we) => {
        try {
          r.console.warn("[claude-suite:cse]", we);
        } catch {}
      },
      K = {
        frames: 0,
        tasks: 0,
        deferredTasks: 0,
        forcedLowTasks: 0,
        lateLowFrames: 0,
        taskErrors: 0,
        frameMs: 0,
        maxFrameMs: 0,
        overBudget: 0,
        domBatches: 0,
        domRecords: 0,
        domFilterCalls: 0,
        domDeliveries: 0,
        domErrors: 0,
        clones: 0,
        cloneSkipped: 0,
        cloneMs: 0,
        maxCloneMs: 0,
        cloneUnsafe: 0,
        layoutMeasured: 0,
        layoutApplied: 0,
        layoutInvalidated: 0,
        layoutErrors: 0,
        layoutIndexBuilds: 0,
        layoutIndexHits: 0,
        layoutScopeBuilds: 0,
        layoutScopeHits: 0,
      };
    let b = 0,
      u = !1,
      t = !1,
      o = "auto",
      y = null,
      x = 0,
      L = null,
      // Swap whole queues so work scheduled from callbacks waits one frame.
      pending = queues(),
      running = queues();
    function queues() {
      return {read:new Map(), pipeline:new Map(), mixed:new Map(), low:new Map()};
    }
    function size(q) {
      return q.read.size + q.pipeline.size + q.mixed.size + q.low.size;
    }
    function remove(q,id) {
      return q.mixed.delete(id) || q.pipeline.delete(id) || q.read.delete(id) || q.low.delete(id);
    }
    const d = new Map(), standalone = new Map(),
      A = [],
      intervals = [],
      R = new Map();
    let frameSerial = 0, cursor = 0, Z = 0.015,
      fe = 1e3 / 60,
      T = {},
      xe = -1 / 0,
      Te = 0,
      $e = !1;
    const enabled = () => t && o !== "off",
      motion = createMotionCore(r, () => o, z),
      geometry = createGeometryCore(enabled, r),
      style = createStyleCore(enabled, geometry.invalidate),
      resources = createResourceCore(H),
      guard = createHostGuard(H),
      at = "__CLAUDE_SUITE_ENGINE__",
      Ke = Object.freeze({
        version,
        snapshot,
      });
    // RAF-compatible ports use the same queue and cancellation namespace,
    // including pending work when the user changes mode mid-gesture.
    const modeListeners = new Set();
    const submitted = {};
    const frames = {};
    for (const name of ["stream","process","icons","sidebar","switches"]) {
      frames[name] = {
        requestAnimationFrame(fn) {
          const id = schedule(fn);
          if (id) submitted[name]++;
          return id;
        },
        cancelAnimationFrame: cancel,
      };
    }
    const load = () => o === "performance" ? 1 : o === "auto" ? motion.pressure?.() ?? 0 : 0;
    function lowPolicy() {
      if (o === "off") return null;
      if (o === "quality") return quality;
      if (o === "performance") return economy;
      return adaptive[motion.pressure?.() ?? 0] ?? adaptive[0];
    }
    function setMode(we) {
      const previous = o;
      o = I.has(we) ? we : "auto";
      motion.modeChanged();
      if (t && previous !== o) for (const fn of [...modeListeners]) {
        try { fn(o); } catch (error) { H(error) }
      }
    }
    function start(we, Me) {
      if (u) throw new Error("CSE cannot start during teardown");
      (t && stop(), setMode(Me));
      for (const Ue of Object.keys(K)) K[Ue] = 0;
      for (const name of Object.keys(frames)) submitted[name] = 0;
      ((Z = 0.015),
        (fe = 1e3 / 60),
        (L = null),
        (A.length = intervals.length = cursor = 0),
        (xe = -1 / 0),
        (Te = 0),
        ($e = !1),
        guard.reset(),
        (T = Object.freeze({
          raf:
            typeof r.requestAnimationFrame == "function" &&
            typeof r.cancelAnimationFrame == "function",
          mutationObserver: typeof r.MutationObserver == "function",
          resizeObserver: typeof r.ResizeObserver == "function",
          webAnimations: typeof r.Element?.prototype?.animate == "function",
          contentVisibility: probeCapability(() =>
            r.CSS?.supports?.("content-visibility", "auto"),
          ),
          intrinsicBlockSize: probeCapability(() =>
            r.CSS?.supports?.("contain-intrinsic-block-size", "auto 100px"),
          ),
          slots:
            typeof we?.slots?.inject == "function" &&
            typeof we?.slots?.register == "function",
          effect: typeof we?.effect == "function",
        })),
        (t = !0),
        resources.start(),
        style.reset(),
        geometry.reset());
      try {
        motion.start();
      } catch (error) {
        throw (stop(), error);
      }
      try {
        at in r ||
          Object.defineProperty(r, at, {
            value: Ke,
            configurable: !0,
          });
      } catch {}
      const Ne = b;
      return () => {
        Ne === b && stop();
      };
    }
    function stop() {
      if (u) return;
      ((u = !0), (t = !1), b++);
      const we = y,
        Me = [...d.values()];
      ((y = null),
        Object.values(pending).forEach(q => q.clear()),
        Object.values(running).forEach(q => q.clear()),
        standalone.clear(),
        modeListeners.clear(),
        geometry.endFrame(),
        d.clear(),
        (L = null),
        (A.length = intervals.length = cursor = 0),
        ($e = !1),
        guard.reset());
      const Ne = (Ue) => {
        try {
          Ue();
        } catch (error) {
          H(error);
        }
      };
      try {
        we && Ne(() => r.cancelAnimationFrame(we.handle));
        for (const Ue of Me) Ne(() => r.cancelAnimationFrame(Ue));
        (Ne(() => motion.stop()), Ne(() => resources.stop()));
        try {
          r[at] === Ke && delete r[at];
        } catch {}
      } finally {
        u = !1;
      }
    }
    function attachTelemetry(we, Me) {
      return !we || typeof Me != "function"
        ? () => {}
        : (R.set(we, Me),
          () => {
            R.get(we) === Me && R.delete(we);
          });
    }
    function snapshot() {
      const we = {};
      for (const [Me, Ne] of R)
        try {
          we[Me] = Ne();
        } catch {}
      return {
        version,
        active: t,
        mode: o,
        frameRequests: {...submitted},
        load: load(),
        capabilities: {
          ...T,
        },
        lowPolicy: enabled() ? { ...lowPolicy() } : null,
        lowPending: pending.low.size + running.low.size,
        frameIntervalMs: +fe.toFixed(2),
        estimatedCloneMsPerNode: +Z.toFixed(5),
        pendingTasks: size(pending) + size(running) + standalone.size + d.size,
        motion: motion.snapshot(),
        style: style.snapshot(),
        geometry: geometry.snapshot(),
        resources: resources.snapshot(),
        guard: guard.snapshot(),
        ...we,
        ...K,
      };
    }
    function C(we, Me) {
      const Ne = b;
      try {
        we(Me);
      } catch (error) {
        (Ne === b && K.taskErrors++, H(error));
      }
    }
    function F() {
      if (y) return;
      const we = b,
        Me = {
          handle: null,
        };
      y = Me;
      try {
        Me.handle = r.requestAnimationFrame((Ne) => {
          we === b && y === Me && runFrame(Ne);
        });
      } catch (error) {
        throw (y === Me && (y = null), error);
      }
    }
    function schedule(we, Me = "mixed", Ne = null) {
      if (!t || typeof we != "function" || !T.raf) return 0;
      const Ue = ++x;
      if (!enabled()) {
        const mt = b;
        return (
          d.set(
            Ue,
            r.requestAnimationFrame((Ce) => {
              if (!(mt !== b || !d.delete(Ue) || !t)) {
                Ne &&
                  standalone.set(Ue, {
                    pipeline: Ne,
                  });
                try {
                  C(we, Ce);
                } finally {
                  standalone.delete(Ue);
                }
              }
            }),
          ),
          Ue
        );
      }
      const queue = Ne ? pending.pipeline :
        Me === "read" ? pending.read : Me === "low" ? pending.low : pending.mixed;
      queue.set(Ue, Ne ? {id:Ue, pipeline:Ne, value:undefined} :
        {id:Ue, fn:we, queuedAt:frameSerial});
      try {
        F();
      } catch (error) {
        throw (queue.delete(Ue), error);
      }
      return Ue;
    }
    function schedulePipeline(we, Me, Ne) {
      if (typeof we != "function" || typeof Ne != "function") return 0;
      const Ue = typeof Me == "function" ? Me : (mt) => mt,
        ut = schedule(
          enabled() ? we : (mt) => {
            const Ce = b,
              E = we(mt);
            if (Ce !== b || !t || !standalone.has(ut)) return;
            const k = Ue(E, mt);
            Ce === b && t && standalone.has(ut) && Ne(k, mt);
          },
          "pipeline",
          {
            measure: we,
            compute: Ue,
            mutate: Ne,
          },
        );
      return ut;
    }
    // Promote a delayed refresh without a second RAF or a new task id.
    function promote(id) {
      const task = pending.low.get(id);
      if (!task) return false;
      pending.low.delete(id);
      pending.mixed.set(id, task);
      return true;
    }
    function cancel(we) {
      const Me = d.get(we),
        Ne = d.delete(we);
      if ((remove(pending,we), remove(running,we), standalone.delete(we), Ne))
        try {
          r.cancelAnimationFrame(Me);
        } catch (error) {
          H(error);
        }
      if (y && !size(pending)) {
        const Ue = y;
        y = null;
        try {
          r.cancelAnimationFrame(Ue.handle);
        } catch (error) {
          H(error);
        }
      }
    }
    function runFrame(we) {
      if (((y = null), !t)) return;
      frameSerial++;
      const Me = L === null ? 0 : we - L,
        Ne = $e && Me > 0 && Me < 1e3 ? Me : 0;
      if (
        ((L = we),
        r.document?.visibilityState !== "hidden" &&
          Me >= 3 &&
          Me <= 25)
      ) {
        // Preserve the exact lower quartile of the last 16 valid intervals.
        const old = A[cursor];
        if (old !== Me) {
          A[cursor] = Me;
          let pos = old === undefined ? intervals.length : intervals.indexOf(old);
          while (pos > 0 && intervals[pos - 1] > Me) {
            intervals[pos] = intervals[pos - 1];
            pos--;
          }
          while (pos + 1 < intervals.length && intervals[pos + 1] < Me) {
            intervals[pos] = intervals[pos + 1];
            pos++;
          }
          intervals[pos] = Me;
          if (intervals.length >= 5) fe = intervals[intervals.length >> 2];
        }
        cursor = (cursor + 1) % 16;
      }
      const Ue = Y(),
        ut = b,
        batch = pending;
      pending = running;
      running = batch;
      const pipeline = batch.pipeline;
      if (batch.read.size || pipeline.size) {
        geometry.beginFrame();
        try {
          for (const task of batch.read.values()) {
            batch.read.delete(task.id);
            K.tasks++;
            C(task.fn,we);
            if (ut !== b) return;
          }
          for (const task of pipeline.values()) {
            try {
              K.tasks++;
              task.value = task.pipeline.measure(we);
            } catch (err) {
              pipeline.delete(task.id);
              if (ut === b) K.taskErrors++;
              H(err);
            }
            if (ut !== b) return;
          }
          for (const task of pipeline.values()) {
            try {
              task.value = task.pipeline.compute(task.value,we);
            } catch (err) {
              pipeline.delete(task.id);
              if (ut === b) K.taskErrors++;
              H(err);
            }
            if (ut !== b) return;
          }
        } finally {
          geometry.endFrame();
        }
        for (const task of pipeline.values()) {
          pipeline.delete(task.id);
          try { task.pipeline.mutate(task.value,we); }
          catch (err) { if (ut === b) K.taskErrors++; H(err); }
          if (ut !== b) return;
        }
      }
      for (const task of batch.mixed.values()) {
        batch.mixed.delete(task.id);
        K.tasks++;
        C(task.fn,we);
        if (ut !== b) return;
      }
      if (batch.low.size) {
        // Sample once per batch, including work queued before a mode change.
        // Off drains the old queue once. New tasks already use native RAF.
        const policy = lowPolicy();
        const lag = Number.isFinite(we) ? Math.max(0, Ue - we) : 0;
        const available = policy ? Math.max(0, fe * policy.cutoff - lag) : Infinity;
        const deadline = policy ? Ue + Math.min(fe * policy.share, available) : Infinity;
        if (!available) K.lateLowFrames++;
        // Retain the FIFO tail in place. Under sustained load only the
        // oldest overdue callback may exceed the soft budget each frame.
        let progressed = false;
        for (const task of batch.low.values()) {
          if (policy && Y() >= deadline) {
            if (progressed || frameSerial - task.queuedAt <= policy.wait) {
              K.deferredTasks += batch.low.size;
              for (const next of pending.low.values()) batch.low.set(next.id,next);
              pending.low.clear();
              const fresh = pending.low;
              pending.low = batch.low;
              batch.low = fresh;
              break;
            }
            K.forcedLowTasks++;
          }
          batch.low.delete(task.id);
          progressed = true;
          K.tasks++;
          C(task.fn,we);
          if (ut !== b) return;
        }
      }
      if (size(pending) && !y)
        try { F(); } catch (err) { H(err); }
      const oe = Y() - Ue;
      (K.frames++,
        (K.frameMs += oe),
        (K.maxFrameMs = Math.max(K.maxFrameMs, oe)),
        oe > Math.max(1, fe * 0.2) && K.overBudget++,
        ($e = size(pending) > 0),
        motion.sampleFrame(oe, fe, Ne));
    }
    const dispatch = createDispatcher(K, enabled, () => t ? b : null, H);
    function he() {
      K.cloneUnsafe++;
    }
    function legacyCloneSafe(we, Me = null) {
      let Ne = 0,
        Ue = 0;
      const ut = {
        attributes: 0,
        limit: 512 * 1024,
      };
      if (Me && !safeCloneNode(Me, ut)) return (he(), !1);
      for (const mt of we) {
        const Ce = r.document.createTreeWalker(mt, 4294967295);
        do {
          const currentNode = Ce.currentNode;
          if (
            ++Ne > 1e4 ||
            !safeCloneNode(currentNode, ut) ||
            ((currentNode.nodeType === 3 || currentNode.nodeType === 4) && (Ue += currentNode.length),
            Ue > 256 * 1024)
          )
            return (he(), !1);
        } while (Ce.nextNode());
      }
      return !0;
    }
    function planClone(we, Me, Ne = 0, Ue = null) {
      if (!enabled()) return null;
      const ut = Y();
      ut - xe >= fe && ((xe = ut), (Te = 0));
      const mt =
          o === "quality"
            ? Math.min(8, fe * 0.45)
            : o === "performance"
              ? Math.min(2, fe * 0.15)
              : Math.min(4, fe * 0.25),
        Ce = Math.max(0, mt * motion.cloneBudgetScale() - Te),
        E = Math.min(
          Me,
          Math.floor(Ce / Math.max(0.004, Z)),
          o === "quality" ? 1200 : o === "performance" ? 240 : 700,
        );
      let k = Ne,
        oe = 0;
      const pe = {
          attributes: 0,
          limit: 256 * 1024,
        },
        ee = () => (K.cloneSkipped++, (Te += Math.max(0, Y() - ut)), null);
      if (E <= 0 || r.document?.visibilityState === "hidden") return ee();
      if (Ue && !safeCloneNode(Ue, pe)) return (he(), ee());
      for (const Fe of we) {
        const tt = r.document.createTreeWalker(Fe, 4294967295);
        do {
          const currentNode = tt.currentNode;
          if (++k > E) return ee();
          if (!safeCloneNode(currentNode, pe)) return (he(), ee());
          if (
            ((currentNode.nodeType === 3 || currentNode.nodeType === 4) && (oe += currentNode.length),
            oe > 128 * 1024 || (k % 32 === 0 && Y() - ut > Ce))
          )
            return ee();
        } while (tt.nextNode());
      }
      return Y() - ut > Ce
        ? ee()
        : {
            count: k,
            startAt: ut,
            generation: b,
          };
    }
    function finishClone(we) {
      if (!we || we.generation !== b || !t) return;
      const Me = Math.max(0, Y() - we.startAt);
      if (
        ((Te += Me),
        K.clones++,
        (K.cloneMs += Me),
        (K.maxCloneMs = Math.max(K.maxCloneMs, Me)),
        we.count >= 16)
      ) {
        const Ne = Math.max(0.004, Math.min(0.25, Me / we.count));
        Z = Math.max(0.004, Math.min(0.25, Z * 0.8 + Ne * 0.2));
      }
    }
    function countLayout(we, Me = 1) {
      t && V.has(we) && (K[we] += Me);
    }
    return {
      start,
      stop,
      setMode,
      onMode(fn) {
        modeListeners.add(fn);
        return () => modeListeners.delete(fn);
      },
      enabled,
      snapshot,
      schedule,
      frames,
      load,
      schedulePipeline,
      promote,
      cancel,
      motion,
      style,
      geometry,
      resources,
      guard,
      dispatch,
      planClone,
      finishClone,
      legacyCloneSafe,
      countLayout,
      attachTelemetry,
    };
  }
  return {
    safeCloneNode,
    listenerMask,
    createCse,
    MUTATION_CHILD,
    MUTATION_ATTR,
    MUTATION_CHAR,
    MUTATION_ALL,
  };
}
