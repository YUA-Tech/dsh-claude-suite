// Host anchor contracts.
//
// The host renames its CSS-module hashes, moves panes and re-slots controls on
// every release, and a feature whose anchor quietly disappears used to be
// indistinguishable from a feature the user turned off: the panel simply never
// appeared, with nothing anywhere to say which element the suite was looking
// for.
//
// A contract states, per feature, which host elements it needs. The core probes
// them once when the feature installs, keeps watching until they show up or the
// deadline passes, and then hands the feature a chance to release itself. A
// probe never throws into the host: a missing anchor is a degraded feature, not
// a broken page, and the settings panel reads `status()` so a user can see what
// went missing without opening the console.

export default function initContracts() {
  function createContractCore({ env = null, timeoutMs = 6000 } = {}) {
    const entries = new Map(),
      subscribers = new Set(),
      reported = new Set();
    const doc = () => env?.document ?? null;

    function status() {
      const out = [];
      for (const entry of entries.values())
        out.push({
          name: entry.name,
          label: entry.label,
          labelEn: entry.labelEn,
          state: entry.state,
          reason: entry.reason,
          missing: entry.missing.slice(),
          anchors: entry.anchors.map((a) => ({
            id: a.id,
            selector: a.selector,
            required: a.required,
          })),
        });
      return out;
    }

    function emit() {
      if (!subscribers.size) return;
      const snapshot = status();
      for (const fn of [...subscribers]) {
        try {
          fn(snapshot);
        } catch {}
      }
    }

    function mark(entry, state, { reason = null, missing = [] } = {}) {
      const changed =
        entry.state !== state ||
        entry.reason !== reason ||
        entry.missing.length !== missing.length ||
        entry.missing.some((id, i) => id !== missing[i]);
      if (!changed) return;
      entry.state = state;
      entry.reason = reason;
      entry.missing = missing.slice();
      emit();
    }

    function messageOf(err) {
      try {
        return String(err?.message ?? err ?? "unknown");
      } catch {
        return "unknown";
      }
    }

    // One line per feature, once: a degraded module is not normal operation, but
    // it must never turn into a stream of console noise either.
    function report(name, err) {
      if (reported.has(name)) return;
      reported.add(name);
      try {
        env?.console?.warn?.("[claude-suite] " + name + " 已降级", err);
      } catch {}
    }

    function declare(name, spec = {}) {
      const anchors = (Array.isArray(spec.anchors) ? spec.anchors : []).map(
        (anchor, i) => ({
          id:
            typeof anchor?.id == "string" && anchor.id
              ? anchor.id
              : "anchor" + (i + 1),
          selector: String(anchor?.selector ?? ""),
          required: anchor?.required !== false,
        }),
      );
      const entry = {
        name,
        label: typeof spec.label == "string" && spec.label ? spec.label : name,
        labelEn:
          typeof spec.labelEn == "string" && spec.labelEn
            ? spec.labelEn
            : typeof spec.label == "string" && spec.label
              ? spec.label
              : name,
        anchors,
        timeoutMs: Number.isFinite(spec.timeoutMs) ? spec.timeoutMs : timeoutMs,
        state: "idle",
        reason: null,
        missing: [],
        watchers: new Set(),
      };
      entries.set(name, entry);
      return entry;
    }

    function probe(name, root = null) {
      const entry = entries.get(name);
      const found = {},
        missing = [];
      if (!entry) return { ok: true, missing, found };
      const scope = root ?? doc();
      for (const anchor of entry.anchors) {
        let el = null;
        try {
          el = scope?.querySelector?.(anchor.selector) ?? null;
        } catch {
          el = null;
        }
        if (el) found[anchor.id] = el;
        else if (anchor.required) missing.push(anchor.id);
      }
      return { ok: missing.length === 0, missing, found };
    }

    // Probe now; when an anchor is still missing, watch the document until it
    // appears or the deadline passes. `onMissing` is the feature's chance to
    // release its listeners and stylesheets; the watcher itself is always
    // released, by readiness, by the deadline, or by the returned function.
    function requireAnchors(
      name,
      { root = null, onReady = null, onMissing = null, timeoutMs = null } = {},
    ) {
      const entry = entries.get(name);
      if (!entry) {
        try {
          onReady?.({});
        } catch {}
        return () => {};
      }
      const scope = root ?? doc();
      const deadline = Number.isFinite(timeoutMs) ? timeoutMs : entry.timeoutMs;
      let done = false,
        timer = null,
        observer = null;
      const stop = () => {
        if (done) return;
        done = true;
        try {
          observer?.disconnect();
        } catch {}
        observer = null;
        if (timer != null) {
          try {
            env?.clearTimeout?.(timer);
          } catch {}
          timer = null;
        }
        entry.watchers.delete(stop);
      };
      const settle = (result) => {
        stop();
        if (result.ok) {
          mark(entry, "ok", { missing: [] });
          try {
            onReady?.(result.found);
          } catch (err) {
            mark(entry, "degraded", { reason: "error:" + messageOf(err) });
            report(name, err);
          }
        } else {
          mark(entry, "degraded", {
            reason: "anchor-missing",
            missing: result.missing,
          });
          try {
            onMissing?.(result.missing);
          } catch {}
        }
      };
      const check = () => {
        if (done) return;
        let result = null;
        try {
          result = probe(name, scope);
        } catch {
          return;
        }
        if (result.ok) settle(result);
      };
      const first = probe(name, scope);
      if (first.ok) {
        settle(first);
        return stop;
      }
      mark(entry, "pending", { missing: first.missing });
      const Observer = env?.MutationObserver;
      if (typeof Observer == "function" && scope) {
        try {
          observer = new Observer(() => check());
          observer.observe(scope, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: [
              "class",
              "data-slot",
              "data-dockkit-pane",
              "data-dockkit-pane-active",
              "data-chat-flow-kind",
              "data-composer-card",
              "data-shortcut-modal",
            ],
          });
        } catch {
          observer = null;
        }
      }
      if (deadline > 0 && typeof env?.setTimeout == "function") {
        timer = env.setTimeout(() => {
          timer = null;
          if (done) return;
          settle(probe(name, scope));
        }, deadline);
        // A pending deadline must never keep a host page — or a test runner —
        // alive on its own.
        try {
          timer?.unref?.();
        } catch {}
      }
      if (!observer && timer == null) settle(first);
      entry.watchers.add(stop);
      return stop;
    }

    // The boundary every feature installs behind: a throw degrades that feature
    // alone and returns the fallback, so the caller keeps going.
    function guard(name, fn, fallback) {
      const entry = entries.get(name);
      try {
        const out = fn();
        if (entry && entry.state === "idle" && !entry.anchors.length)
          mark(entry, "ok");
        return out;
      } catch (err) {
        if (entry)
          mark(entry, "degraded", { reason: "error:" + messageOf(err) });
        report(name, err);
        return fallback;
      }
    }

    // A module the user switched off is neither healthy nor broken; the panel
    // says so instead of leaving a stale verdict from the last time it ran.
    function off(name) {
      const entry = entries.get(name);
      if (!entry) return;
      for (const stop of [...entry.watchers]) {
        try {
          stop();
        } catch {}
      }
      entry.watchers.clear();
      mark(entry, "off", { reason: "disabled", missing: [] });
    }

    function unavailable(name, reason) {
      const entry = entries.get(name);
      if (!entry) return;
      mark(entry, "degraded", { reason: String(reason ?? "unavailable") });
    }

    function release(name) {
      const entry = entries.get(name);
      if (!entry) return;
      for (const stop of [...entry.watchers]) {
        try {
          stop();
        } catch {}
      }
      entry.watchers.clear();
    }

    function releaseAll() {
      for (const name of entries.keys()) release(name);
    }

    function subscribe(fn) {
      if (typeof fn != "function") return () => {};
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    }

    return {
      declare,
      probe,
      require: requireAnchors,
      guard,
      off,
      unavailable,
      status,
      subscribe,
      release,
      releaseAll,
      watching: () => {
        let n = 0;
        for (const entry of entries.values()) n += entry.watchers.size;
        return n;
      },
    };
  }
  return { createContractCore };
}
