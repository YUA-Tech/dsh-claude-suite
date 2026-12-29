/**
 * On-demand loader for the deferred chunk.
 *
 * The chunk is a classic script served from the plugin's own immutable route, so
 * it needs no host module API: it announces itself on a global and the entry
 * picks it up. Every way this can fail - a desktop composition without a web
 * server, a proxy that strips the route, a slow network - ends the same way: the
 * promise resolves null, the caller keeps its feature off, and the reason stays
 * readable through `status()` instead of reaching the console.
 */
// The entry creates the loader once; modules that only need the payload later
// (the sidebar's dialogs, for one) ask for it through this instead of having the
// loader threaded through every factory signature.
let active = null;
export function ensureLazy() {
  return active ? active.ensure() : Promise.resolve(null);
}

export default function initLazy(env, chunk, entrySrc = "") {
  const GLOBAL = "__CLAUDE_SUITE_LAZY__";
  const TIMEOUT_MS = 8000;
  const state = {
    status: "idle",
    reason: "",
    payload: null,
    promise: null,
    scheduled: false,
    offs: [],
  };
  // Every way the chunk can be reached, best first: the content-addressed route
  // this build names, the same bytes under a name that never changes (a host
  // running a stale entry bundle still finds them), and finally the file that
  // sits next to the entry script the host already serves.
  const candidates = [];
  const originOf = (raw) => {
    try {
      return new URL(raw).origin;
    } catch {
      return "";
    }
  };
  const pageOrigin = originOf(env?.location?.href || "");
  const push = (url) => {
    if (typeof url != "string" || !url || candidates.includes(url)) return;
    if (url.startsWith("/") && !url.startsWith("//")) {
      candidates.push(url);
      return;
    }
    if (/^https?:/i.test(url)) {
      if (!pageOrigin || originOf(url) === pageOrigin) candidates.push(url);
    }
  };
  push(chunk?.route);
  push(chunk?.stableRoute);
  try {
    const base = new URL(
      entrySrc || env?.document?.currentScript?.src || "",
      env?.location?.href ?? "http://localhost/",
    );
    // DSH's combo URL encodes the entry in the query, not the pathname.
    // Only request our fixed sibling, on this origin, at this exact revision.
    // A server that hasn't restarted may still pin the previous stable route.
    const revision = base.pathname === "/plugins/" &&
      /^\?\?(?:[^,&?]+,)*dsh-claude-suite\/client\.js(?:,[^,&?]+)*&rev=([a-zA-Z0-9._-]+)$/.exec(base.search);
    const page = revision && new URL(env.location.href);
    if (page && base.host === page.host && base.protocol === page.protocol) {
      // Web's combo route lists only declared client entries. Try the
      // content-addressed chunk first, keeping desktop's pinned revision.
      const sibling = "/plugins/dsh-claude-suite/client.lazy.js?rev=" + revision[1];
      if (base.protocol === "dsh-app:") candidates.unshift(sibling);
      else push(sibling);
    } else if (base.protocol === "http:" || base.protocol === "https:") {
      const resolved = new URL(chunk?.file || "client.lazy.js", base);
      if (resolved.origin === base.origin) push(resolved.href);
    }
  } catch {}
  const capable = () =>
    typeof env?.HTMLScriptElement === "function" &&
    typeof env?.document?.createElement === "function" &&
    typeof env?.document?.head?.appendChild === "function" &&
    candidates.length > 0;
  const release = () => {
    const offs = state.offs;
    state.offs = [];
    for (const off of offs) {
      try {
        off();
      } catch {}
    }
  };

  // Startup subscribers share one paint barrier. Explicit intent still calls
  // ensure() directly. Hidden windows may not receive a frame.
  let startup = null, cancelStartup = null;
  function afterPaint(clock = env) {
    if (state.promise || !clock.requestAnimationFrame || !env.setTimeout) return ensure();
    if (startup) return startup;
    startup = new Promise(resolve => {
      let frame, timer, done = false;
      const finish = (load) => {
        if (done) return;
        done = true;
        clock.cancelAnimationFrame?.(frame);
        env.clearTimeout?.(timer);
        cancelStartup = null;
        resolve(load ? ensure() : null);
      };
      cancelStartup = () => finish(false);
      timer = env.setTimeout(() => finish(true), 150);
      frame = clock.requestAnimationFrame(() => {
        if (!done) frame = clock.requestAnimationFrame(() => finish(true));
      });
    });
    return startup;
  }

  let cancel = null;
  function dispose() {
    cancelStartup?.();
    startup = null;
    cancel?.();
    release();
    state.scheduled = false;
    state.promise = state.payload = null;
    state.status = "idle";
    state.reason = "";
    if (active === api) active = null;
  }

  function ensure() {
    if (state.promise) return state.promise;
    release(); // Remove idle and intent triggers even for a cached payload.
    const ready = env?.[GLOBAL];
    if (ready && (!chunk?.build || ready.build === chunk.build)) {
      state.status = "ready";
      state.payload = ready;
      state.promise = Promise.resolve(ready);
      return state.promise;
    }
    if (!capable()) {
      state.status = "unavailable";
      state.reason = "no-script-host";
      state.promise = Promise.resolve(null);
      return state.promise;
    }
    state.status = "loading";
    state.promise = new Promise((resolve) => {
      let done = false,
        index = 0,
        timer = null,
        script = null;
      const finish = (payload, reason) => {
        if (done) return;
        done = true;
        cancel = null;
        release();
        state.payload = payload || null;
        state.status = payload ? "ready" : "unavailable";
        state.reason = payload ? "" : reason;
        if (!payload && reason !== "disposed")
          env.console?.warn?.(
            "[claude-suite] deferred chunk unavailable (" +
              reason +
              "); its features stay off",
          );
        resolve(payload || null);
      };
      cancel = () => finish(null, "disposed");
      const drop = () => {
        if (script) {
          script.onload = null;
          script.onerror = null;
          try { script.remove?.(); } catch {}
          script = null;
        }
      };
      const attempt = () => {
        if (done) return;
        if (index >= candidates.length) return finish(null, state.reason || "network");
        const url = candidates[index++];
        const attemptId = index;
        const next = (reason) => {
          if (done || index !== attemptId) return;
          state.reason = reason;
          drop();
          attempt();
        };
        try {
          script = env.document.createElement("script");
          script.async = true;
          try {
            script.referrerPolicy = "no-referrer";
          } catch {}
          script.onload = () => {
            if (done || index !== attemptId) return;
            const payload = env[GLOBAL] || null;
            if (payload && chunk?.build && payload.build !== chunk.build) next("build-mismatch");
            else if (payload) finish(payload, "");
            else next("empty-chunk");
          };
          script.onerror = () => next("network");
          script.src = url;
          env.document.head.appendChild(script);
        } catch {
          next("append-failed");
        }
      };
      // One deadline for the entire route chain, independent of script cleanup.
      state.offs.push(drop, () => {
        if (timer != null) env.clearTimeout?.(timer);
      });
      try {
        timer = env.setTimeout?.(() => finish(null, "timeout"), TIMEOUT_MS);
      } catch {}
      attempt();
    });
    return state.promise;
  }

  /**
   * Warm the chunk without spending the first paint on it: the first intent the
   * user shows, or the first idle period, whichever comes first. Nothing is
   * scheduled when the environment cannot host a script at all.
   */
  function schedule() {
    if (startup || state.promise || state.scheduled || !capable()) return;
    state.scheduled = true;
    const kick = () => {
      ensure();
    };
    const doc = env.document;
    for (const type of ["pointerdown", "keydown"]) {
      if (typeof doc?.addEventListener != "function") continue;
      doc.addEventListener(type, kick, {
        once: true,
        capture: true,
        passive: true,
      });
      state.offs.push(() =>
        doc.removeEventListener?.(type, kick, { capture: true }),
      );
    }
    if (typeof env.requestIdleCallback == "function") {
      const id = env.requestIdleCallback(kick, { timeout: 4000 });
      state.offs.push(() => env.cancelIdleCallback?.(id));
    } else {
      const id = env.setTimeout?.(kick, 2000) || 0;
      state.offs.push(() => {
        if (id) env.clearTimeout?.(id);
      });
    }
  }

  const api = {
    ensure,
    afterPaint,
    schedule,
    dispose,
    status: () => ({ status: state.status, reason: state.reason }),
  };
  active = api;
  return api;
}
