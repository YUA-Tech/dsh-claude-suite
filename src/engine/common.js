export default function initCommon() {
  const hasOwnProperty = Object.prototype.hasOwnProperty,
    REDUCE_MOTION_QUERY = "(prefers-reduced-motion: reduce)",
    FORCED_COLORS_QUERY = "(forced-colors: active)",
    DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)",
    MORE_CONTRAST_QUERY = "(prefers-contrast: more)";
  function isZhLocale(env) {
    const language = String(
      env?.document?.documentElement?.lang || env?.navigator?.language || "",
    ).toLowerCase();
    return !language || language.startsWith("zh");
  }
  function hasOwn(object, key) {
    return object != null && hasOwnProperty.call(object, key);
  }
  function lastOf(items) {
    return items && items.length ? items[items.length - 1] : void 0;
  }
  function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }
  function asMs(timestamp) {
    if (typeof timestamp != "number" || !Number.isFinite(timestamp) || timestamp <= 0) return 0;
    const milliseconds = timestamp > 1e12 ? timestamp : timestamp * 1e3;
    return milliseconds <= 864e13 ? milliseconds : 0;
  }
  function withTimeout(task, timeoutMs = 5e3, message = "host request timeout") {
    let timer = 0;
    const operation =
        typeof task == "function" ? Promise.resolve().then(task) : Promise.resolve(task),
      timeout = new Promise((_, s) => {
        timer = setTimeout(() => s(new Error(message)), timeoutMs);
      });
    return Promise.race([operation, timeout]).finally(() => {
      timer && clearTimeout(timer);
    });
  }
  function composeAbortSignal(parentSignal, timeoutMs) {
    if (typeof AbortController != "function")
      return {
        signal: parentSignal || void 0,
        dispose() {},
      };
    const controller = new AbortController();
    let timer = 0;
    const abort = () => {
      try {
        controller.abort(parentSignal?.reason);
      } catch {
        controller.abort();
      }
    };
    if (parentSignal) {
      if (parentSignal.aborted)
        return (
          abort(),
          {
            signal: controller.signal,
            dispose() {},
          }
        );
      parentSignal.addEventListener?.("abort", abort, {
        once: !0,
      });
    }
    Number.isFinite(timeoutMs) &&
      timeoutMs > 0 &&
      (timer = setTimeout(() => {
        try {
          controller.abort(new Error("request timed out"));
        } catch {
          controller.abort();
        }
      }, timeoutMs));
    const dispose = () => {
      (timer && (clearTimeout(timer), (timer = 0)), parentSignal?.removeEventListener?.("abort", abort));
    };
    return {
      signal: controller.signal,
      dispose,
    };
  }
  function createMediaRegistry(env) {
    const N = new Map();
    function X(_) {
      let s = N.get(_);
      if (s) return s;
      let h = null;
      try {
        h = typeof env?.matchMedia == "function" ? env.matchMedia(_) : null;
      } catch {
        h = null;
      }
      const a = new Set();
      let v = !1;
      const r = () => {
        for (const H of [...a])
          try {
            H(!!h?.matches);
          } catch {}
      };
      return (
        (s = {
          mql: h,
          listeners: a,
          attach: () => {
            if (!(v || !h)) {
              v = !0;
              try {
                typeof h.addEventListener == "function"
                  ? h.addEventListener("change", r)
                  : typeof h.addListener == "function" && h.addListener(r);
              } catch {
                v = !1;
              }
            }
          },
          detach: () => {
            if (!(!v || !h)) {
              v = !1;
              try {
                typeof h.removeEventListener == "function"
                  ? h.removeEventListener("change", r)
                  : typeof h.removeListener == "function" &&
                    h.removeListener(r);
              } catch {}
            }
          },
        }),
        N.set(_, s),
        s
      );
    }
    function matches(_) {
      return !!X(_).mql?.matches;
    }
    function subscribe(_, s) {
      if (typeof s != "function") return () => {};
      const h = X(_);
      return (
        h.listeners.add(s),
        h.attach(),
        () => {
          (h.listeners.delete(s), h.listeners.size === 0 && h.detach());
        }
      );
    }
    function dispose() {
      for (const _ of N.values()) (_.listeners.clear(), _.detach());
      N.clear();
    }
    return {
      matches,
      subscribe,
      dispose,
    };
  }
  function copyText(text, doc = globalThis.document, navigatorObject = globalThis.navigator) {
    const q = () => {
      if (!doc?.body) return !1;
      let j;
      const activeElement = doc.activeElement;
      try {
        return (
          (j = doc.createElement("textarea")),
          (j.value = text),
          j.setAttribute("readonly", ""),
          (j.style.position = "fixed"),
          (j.style.opacity = "0"),
          (j.style.pointerEvents = "none"),
          doc.body.appendChild(j),
          j.select(),
          !!doc.execCommand?.("copy")
        );
      } catch {
        return !1;
      } finally {
        try { j?.remove(); } catch {}
        try { if (activeElement?.isConnected) activeElement.focus?.({ preventScroll: true }); } catch {}
      }
    };
    try {
      const clipboard = navigatorObject?.clipboard;
      if (typeof clipboard?.writeText === "function")
        return Promise.resolve(clipboard.writeText(text)).then(() => true, q);
    } catch {}
    return Promise.resolve(q());
  }
  return {
    isZhLocale,
    hasOwn,
    lastOf,
    clamp,
    asMs,
    withTimeout,
    composeAbortSignal,
    createMediaRegistry,
    copyText,
    REDUCE_MOTION_QUERY,
    FORCED_COLORS_QUERY,
    DARK_SCHEME_QUERY,
    MORE_CONTRAST_QUERY,
  };
}
