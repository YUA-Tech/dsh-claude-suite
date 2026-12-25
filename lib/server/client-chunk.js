import { readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

/**
 * The deferred client chunk, served as a static file with a content-addressed
 * route. The route carries the first twelve hex digits of the chunk's SHA-256, so
 * the URL changes whenever the bytes do and the response can be immutable; the
 * build writes the same route into the entry bundle, and a mismatch simply makes
 * the client degrade to "feature off" instead of loading a stale chunk.
 */
export const CHUNK_ROUTE_PREFIX = "/claude-suite-chunk/";
export const CHUNK_FILE = "client.lazy.js";
/**
 * The same bytes under a name that never changes. The entry asks for the hashed
 * route first; this one is what a host with a stale entry bundle - or a proxy
 * that rewrites paths - can still reach, so a hash mismatch costs a cache miss
 * instead of the whole deferred feature set.
 */
export const STABLE_CHUNK_ROUTE = `${CHUNK_ROUTE_PREFIX}client-lazy.js`;
const MAX_CHUNK_BYTES = 4 * 1024 * 1024;

const BASE_HEADERS = Object.freeze({
  "content-type": "text/javascript; charset=utf-8",
  "x-content-type-options": "nosniff",
  "cache-control": "public, max-age=31536000, immutable",
});

const NO_STORE = Object.freeze({
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
});
const STABLE_HEADERS = Object.freeze({
  "content-type": "text/javascript; charset=utf-8",
  "x-content-type-options": "nosniff",
  "cache-control": "no-cache",
});
const ALLOW_HEADERS = Object.freeze({ ...NO_STORE, allow: "GET, HEAD" });

export function chunkRouteFor(digest) {
  return `${CHUNK_ROUTE_PREFIX}client-lazy.${digest.slice(0, 12)}.js`;
}

/** Read and pin the built chunk once; nothing user-provided ever reaches a path. */
export function loadClientChunk() {
  const abs = fileURLToPath(new URL(`../${CHUNK_FILE}`, import.meta.url));
  try {
    const info = statSync(abs);
    if (!info.isFile() || info.size < 1 || info.size > MAX_CHUNK_BYTES)
      return null;
    const body = readFileSync(abs);
    if (body.length !== info.size) return null;
    const digest = createHash("sha256").update(body).digest("hex");
    return Object.freeze({
      abs,
      body,
      etag: `"${digest}"`,
      weakEtag: `W/"${digest}"`,
      route: chunkRouteFor(digest),
      notModifiedHeaders: Object.freeze({ ...BASE_HEADERS, etag: `"${digest}"` }),
    });
  } catch {
    return null;
  }
}

function matchesIfNoneMatch(headerValue, chunk) {
  if (!headerValue) return false;
  const trimmed = headerValue.trim();
  if (trimmed === "*" || trimmed === chunk.etag || trimmed === chunk.weakEtag)
    return true;
  if (!trimmed.includes(",")) return false;
  for (const part of headerValue.split(",")) {
    const token = part.trim();
    if (token === "*" || token === chunk.etag || token === chunk.weakEtag)
      return true;
  }
  return false;
}

export function serveClientChunk(chunk, request, { stable = false } = {}) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: ALLOW_HEADERS });
  }
  const base = stable ? STABLE_HEADERS : BASE_HEADERS;
  if (matchesIfNoneMatch(request.headers.get("if-none-match"), chunk)) {
    return new Response(null, {
      status: 304,
      headers: { ...base, etag: chunk.etag },
    });
  }
  const headers = {
    ...base,
    etag: chunk.etag,
    "content-length": String(chunk.body.length),
  };
  if (request.method === "HEAD")
    return new Response(null, { status: 200, headers });
  return new Response(chunk.body, { status: 200, headers });
}

export function registerChunkRoutes(ctx) {
  const chunk = loadClientChunk();
  if (!chunk) {
    ctx.logger?.warn?.(
      "claude-suite: deferred client chunk unavailable; deferred features stay off. Rebuild the plugin and restart the host.",
    );
    return;
  }
  ctx.inject(["webServer"], (webCtx) => {
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: "exact",
          path: chunk.route,
          resource: (request) => serveClientChunk(chunk, request),
        }),
      "claude-suite: deferred client chunk",
    );
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: "exact",
          path: STABLE_CHUNK_ROUTE,
          resource: (request) => serveClientChunk(chunk, request, { stable: true }),
        }),
      "claude-suite: deferred client chunk (stable route)",
    );
  });
}
