export default function initFontRuntime(commonModule) {
  const { composeAbortSignal } = commonModule;
  // Han routes use quoted URLs. CSS minification can unquote Latin routes.
  const routePattern = /url\((["']?)(\/claude-suite-font\/[\w.-]+\.woff2)\1\)/g;
  const mime = /^font\/woff2(?:;|$)/i,
    maxBytes = 32 * 1024 * 1024,
    timeoutMs = 10000;
  async function readBoundedFontBlob(response, length, signal) {
    if (
      (length !== null &&
        (!Number.isSafeInteger(length) || length < 48 || length > maxBytes)) ||
      signal?.aborted ||
      !response.body?.getReader
    )
      return null;
    const reader = response.body.getReader(),
      chunks = [];
    const deadline = (globalThis.performance?.now() ?? Date.now()) + timeoutMs;
    let size = 0;
    const stop = () => {
      try {
        Promise.resolve(reader.cancel()).catch(() => {});
      } catch {}
    };
    signal?.addEventListener("abort", stop, {
      once: true,
    });
    try {
      if (signal?.aborted) {
        stop();
        return null;
      }
      for (;;) {
        const { done, value } = await reader.read();
        if ((globalThis.performance?.now() ?? Date.now()) >= deadline) {
          stop();
          return null;
        }
        if (signal?.aborted) return null;
        if (done) break;
        if (
          !ArrayBuffer.isView(value) ||
          value.BYTES_PER_ELEMENT !== 1 ||
          value.byteLength > (length ?? maxBytes) - size
        ) {
          stop();
          return null;
        }
        if (value.byteLength) {
          chunks.push(value);
          size += value.byteLength;
        }
      }
      if (size < 48 || (length !== null && size !== length)) return null;
      const blob = new Blob(chunks, {
        type: "font/woff2",
      });
      const header = new DataView(await blob.slice(0, 12).arrayBuffer());
      return header.getUint32(0) === 0x774f4632 &&
        header.getUint32(8) === size &&
        !signal?.aborted
        ? blob
        : null;
    } finally {
      signal?.removeEventListener("abort", stop);
      try {
        reader.releaseLock();
      } catch {}
    }
  }
  const unquote = (v) =>
    String(v || "")
      .trim()
      .replace(/^['"]|['"]$/g, "");
  const weight = (v) =>
    v === "normal"
      ? "400"
      : v === "bold"
        ? "700"
        : String(v || "")
            .trim()
            .replace(/\s+/g, " ");
  const range = (v) =>
    String(v || "")
      .toUpperCase()
      .split(",")
      .map((s) =>
        s
          .trim()
          .replace(
            /U\+([0-9A-F]+)(?:-([0-9A-F]+))?$/,
            (_, a, b) =>
              "U+" +
              parseInt(a, 16).toString(16) +
              (b && parseInt(a, 16) !== parseInt(b, 16)
                ? "-" + parseInt(b, 16).toString(16)
                : ""),
          ),
      )
      .filter(Boolean)
      .sort()
      .join(",");
  function syncFonts(cse, spatial) {
    return (event) => {
      if (
        !Array.from(event.fontfaces || []).some((f) =>
          ["Claude Suite Han Serif", "EB Garamond Variable"].includes(
            unquote(f.family),
          ),
        )
      )
        return;
      cse.geometry.invalidate();
      spatial.notifyLayoutShift("fonts");
    };
  }
  function installSuiteStyle(style, css, env = globalThis) {
    const paths = new Map(),
      base = env.document?.baseURI || "";
    style.textContent = css.replace(routePattern, (match, _quote, path) => {
      try {
        const url = new URL(path.slice(1), base).href;
        paths.set(url, path);
        return `url("${url}")`;
      } catch {
        return match;
      }
    });
    if (paths.size === 0) return () => {};
    const transport = env.__DSH_TRANSPORT__,
      fonts = env.document?.fonts;
    if (
      typeof transport?.fetch !== "function" ||
      !fonts?.addEventListener ||
      typeof AbortController !== "function"
    )
      return () => {};
    const controller = new AbortController();
    const jobs = new Map(),
      queue = [];
    let index;
    // Resolve only URLs emitted by this stylesheet. Cache normalized ranges once.
    function rulesBySource() {
      const byFamily = new Map(),
        byPath = new Map();
      for (const rule of Array.from(style.sheet?.cssRules || [])) {
        if (rule.type !== 5) continue;
        const get = (k) => rule.style.getPropertyValue(k);
        const path = paths.get(/^url\(["']?([^"')]+)["']?\)/.exec(get("src"))?.[1]);
        if (path) {
          const family = unquote(get("font-family"));
          if (!byFamily.has(family)) byFamily.set(family, []);
          if (!byPath.has(path)) byPath.set(path, new Set());
          byPath.get(path).add(rule);
          byFamily.get(family).push({
            path,
            w: weight(get("font-weight") || "400"),
            style: get("font-style") || "normal",
            rule,
          });
        }
      }
      return { byFamily, byPath };
    }
    function applyUrl(job) {
      for (const rule of job.rules) {
        try {
          rule.style.setProperty("src", `url("${job.url}") format("woff2")`);
          job.rules.delete(rule);
        } catch {}
      }
    }
    let active = 0,
      disposed = false;
    const cancelBody = (response) => {
      try {
        Promise.resolve(response?.body?.cancel()).catch(() => {});
      } catch {}
    };
    async function recover(job) {
      const { path } = job;
      const { signal, dispose } = composeAbortSignal(
        controller?.signal,
        timeoutMs,
      );
      let onAbort, response;
      try {
        const pending = Promise.resolve().then(() =>
          disposed
            ? null
            : transport.fetch("api" + path, {
                method: "GET",
                signal,
              }),
        );
        // A transport that ignores cancellation must not keep a concurrency slot forever.
        const abort = new Promise((_, reject) => {
          onAbort = () => reject(new Error("font request cancelled"));
          if (signal?.aborted) onAbort();
          else
            signal?.addEventListener("abort", onAbort, {
              once: true,
            });
        });
        pending.then(
          (r) => {
            if (signal?.aborted || disposed) cancelBody(r);
          },
          () => {},
        );
        response = await Promise.race([pending, abort]);
        if (
          !disposed &&
          !signal?.aborted &&
          [408, 429, 500, 502, 503, 504].includes(response.status)
        ) {
          cancelBody(response);
          throw new Error("temporary font error");
        }
        if (
          disposed ||
          signal?.aborted ||
          !response.ok ||
          !mime.test(response.headers.get("content-type") || "")
        ) {
          cancelBody(response);
          return;
        }
        const raw = response.headers.get("content-length"),
          length = raw === null ? null : Number(raw);
        if (
          length !== null &&
          (!Number.isSafeInteger(length) || length < 48 || length > maxBytes)
        ) {
          cancelBody(response);
          return;
        }
        const blob = await Promise.race([
          readBoundedFontBlob(response, length, signal),
          abort,
        ]);
        if (signal?.aborted && !disposed) throw new Error("font timeout");
        if (!blob || disposed || !style.isConnected) return;
        job.url = URL.createObjectURL(blob);
        applyUrl(job);
      } finally {
        signal?.removeEventListener("abort", onAbort);
        dispose();
      }
    }
    function pump() {
      while (active < 2 && queue.length) {
        if (disposed) return;
        const job = queue.shift();
        active++;
        recover(job)
          .catch(() => {
            if (disposed || job.url || job.retried) return;
            job.retried = true;
            job.timer = setTimeout(() => {
              job.timer = null;
              if (!disposed && style.isConnected) {
                queue.push(job);
                pump();
              }
            }, 250);
          })
          .finally(() => {
            active--;
            pump();
          });
      }
    }
    function onError(event) {
      if (disposed || !style.isConnected) return;
      try {
        if (!event?.fontfaces || event.fontfaces.length === 0) return;
        if (!index) {
          const next = rulesBySource();
          if (!next.byPath.size) return;
          index = next;
        }
      } catch {
        return;
      }
      for (const face of Array.from(event.fontfaces || [])) {
        const candidates = index.byFamily.get(unquote(face.family));
        if (!candidates) continue;
        const w = weight(face.weight),
          u = range(face.unicodeRange);
        const matches = candidates.filter(
          (r) =>
            (!w || w === r.w) &&
            (!face.style || face.style === r.style) &&
            (!u || u === (r.range ??= range(
              r.rule.style.getPropertyValue("unicode-range") || "U+0-10FFFF",
            ))),
        );
        const path = matches[0]?.path;
        if (!path || matches.some((r) => r.path !== path)) continue;
        let job = jobs.get(path);
        if (job) {
          if (job.url && job.rules.size) applyUrl(job);
          continue;
        }
        job = {
          path,
          rules: index.byPath.get(path),
        };
        jobs.set(path, job);
        queue.push(job);
      }
      pump();
    }
    fonts.addEventListener("loadingerror", onError);
    return () => {
      if (disposed) return;
      disposed = true;
      fonts.removeEventListener("loadingerror", onError);
      queue.length = 0;
      controller?.abort();
      for (const job of jobs.values()) {
        if (job.timer != null) clearTimeout(job.timer);
        if (job.url) URL.revokeObjectURL(job.url);
      }
      jobs.clear();
      index = null;
    };
  }
  return {
    readBoundedFontBlob,
    installSuiteStyle,
    syncFonts,
  };
}
