export default function initResources() {
  function createResourceCore(onError = () => {}) {
    const scopes = new Set(),
      transactions = [];
    let stopping = !1,
      stopped = !1,
      rollingBack = false;
    function scope() {
      let disposed = stopping || stopped || rollingBack;
      const cleanups = new Set();
      function own(cleanup) {
        if (typeof cleanup != "function")
          throw new TypeError("Expected cleanup function");
        let active = !0;
        const release = () => {
          if (active) {
            ((active = !1), cleanups.delete(release));
            try {
              cleanup();
            } catch (error) {
              try {
                onError(error);
              } catch {}
            }
          }
        };
        if (disposed || rollingBack) release();
        else {
          cleanups.add(release);
          for (const s of transactions) s.add(release);
        }
        return release;
      }
      function listen(target, type, listener, options) {
        if (disposed || rollingBack || stopping || !target?.addEventListener) return () => {};
        const capture =
          typeof options == "boolean" ? options : !!options?.capture;
        const signal = options?.signal, once = !!options?.once;
        if (signal?.aborted) return () => {};
        let active = true;
        const guarded = (event) => {
          if (!active || disposed || signal?.aborted) return;
          if (once) release();
          listener.call(target, event);
        };
        target.addEventListener(type, guarded, options);
        const release = own(() => {
          active = false;
          signal?.removeEventListener("abort", release);
          target.removeEventListener(type, guarded, capture);
        });
        signal?.addEventListener("abort", release, { once: true });
        return release;
      }
      function observer(Observer, callback) {
        if (disposed || rollingBack || stopping || typeof Observer != "function") return null;
        let active = !0;
        const instance = new Observer((a, v) => {
            active && !disposed && callback(a, v);
          }),
          disconnect = own(() => {
            ((active = !1), instance.disconnect());
          });
        return {
          observe(...a) {
            active && instance.observe(...a);
          },
          unobserve(...a) {
            active && instance.unobserve?.(...a);
          },
          disconnect,
          takeRecords() {
            return active ? (instance.takeRecords?.() ?? []) : [];
          },
        };
      }
      function dispose() {
        if (!disposed) {
          ((disposed = !0), scopes.delete(handle));
          if (cleanups.size) for (const j of [...cleanups].reverse()) j();
        }
      }
      const handle = {
        own,
        listen,
        observer,
        dispose,
        get size() {
          return cleanups.size;
        },
      };
      if (!disposed) {
        scopes.add(handle);
        for (const j of transactions) j.add(dispose);
      }
      return handle;
    }
    function transaction(install) {
      const rollback = new Set();
      transactions.push(rollback);
      try {
        return install();
      } catch (error) {
        const previous = rollingBack;
        rollingBack = true;
        try {
          for (const release of [...rollback].reverse()) release();
        } finally {
          rollingBack = previous;
        }
        throw error;
      } finally {
        transactions.pop();
      }
    }
    function stop() {
      if (!stopping) {
        ((stopping = !0), (stopped = !0));
        try {
          for (const I of [...scopes]) I.dispose();
        } finally {
          stopping = !1;
        }
      }
    }
    function snapshot() {
      let resources = 0;
      for (const V of scopes) resources += V.size;
      return {
        scopes: scopes.size,
        resources,
      };
    }
    function start() {
      stopping || (stopped = !1);
    }
    return {
      scope,
      start,
      stop,
      snapshot,
      transaction,
    };
  }
  return {
    createResourceCore,
  };
}
