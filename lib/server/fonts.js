import digests from "./font-digests.js";
import {
  closeSync,
  fstatSync,
  openSync,
  readSync,
  readFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { open } from "node:fs/promises";
import { Readable } from "node:stream";

import {
  NOTO_PACKAGE,
  NOTO_SERIF_SC_VERSION,
  NOTO_SERIF_SC_FILES,
  EB_PACKAGE,
  EB_GARAMOND_VERSION,
  EB_GARAMOND_FILES,
} from "./font-catalog.js";
export * from "./font-catalog.js";

const BASE_HEADERS = Object.freeze({
  "content-type": "font/woff2",
  "x-content-type-options": "nosniff",
  "cache-control": "public, max-age=31536000, immutable",
});

const NO_STORE = Object.freeze({
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
});
const ALLOW_HEADERS = Object.freeze({ ...NO_STORE, allow: "GET, HEAD" });

function freezeFont(font) {
  return Object.freeze({
    ...font,
    weakEtag: `W/${font.etag}`,
    notModifiedHeaders: Object.freeze({ ...BASE_HEADERS, etag: font.etag }),
  });
}

// The exact npm version is resolved on the server, never by the browser.
// No user-provided path or remote URL is accepted. Missing assets degrade to CSS fallbacks.
function resolvePackageDirectory(packageName, version) {
  const require = createRequire(import.meta.url);
  let directory;
  try {
    directory = dirname(require.resolve(`${packageName}/package.json`));
  } catch {
    try {
      directory = dirname(require.resolve(packageName));
    } catch {
      return null;
    }
  }
  try {
    const manifest = JSON.parse(
      readFileSync(join(directory, "package.json"), "utf8"),
    );
    return manifest.name === packageName && manifest.version === version
      ? directory
      : null;
  } catch {
    return null;
  }
}

const MAX_FONT_BYTES = 32 * 1024 * 1024;
const identity = (info) =>
  [info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs].join(":");

// Explicit directory inspection for offline tools. Never used during registration.
function inspectFont(abs, buffer) {
  let fd;
  try {
    fd = openSync(abs, "r");
    const info = fstatSync(fd);
    if (!info.isFile() || info.size < 48 || info.size > MAX_FONT_BYTES)
      return null;
    const hash = createHash("sha256");
    let total = 0;
    while (total < info.size) {
      const count = readSync(
        fd,
        buffer,
        0,
        Math.min(buffer.length, info.size - total),
        total,
      );
      if (!count) return null;
      if (
        !total &&
        (count < 48 ||
          buffer.readUInt32BE(0) !== 0x774f4632 ||
          buffer.readUInt32BE(8) !== info.size)
      )
        return null;
      hash.update(buffer.subarray(0, count));
      total += count;
    }
    if (identity(fstatSync(fd)) !== identity(info)) return null;
    return { etag: `"${hash.digest("hex")}"`, identity: identity(info) };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function loadPackageFonts(directory, descriptors) {
  if (!directory) return [];
  const fonts = [];
  const buffer = Buffer.allocUnsafe(64 * 1024);
  for (const descriptor of descriptors) {
    const abs = join(directory, "files", descriptor.filename);
    const inspected = inspectFont(abs, buffer);
    if (inspected) fonts.push(freezeFont({ ...descriptor, abs, ...inspected }));
  }
  return fonts;
}

export function loadNotoSerifScFonts(directory) {
  return loadPackageFonts(directory, NOTO_SERIF_SC_FILES);
}

export function loadEbGaramondFonts(directory) {
  return loadPackageFonts(directory, EB_GARAMOND_FILES);
}

function pinnedFonts(directory, descriptors) {
  if (!directory) return [];
  return descriptors.map((descriptor) => {
    const [size, digest] = digests[descriptor.filename];
    return freezeFont({
      ...descriptor,
      abs: join(directory, "files", descriptor.filename),
      size,
      etag: '"' + digest + '"',
    });
  });
}

// Only package metadata and the pinned digest table are needed to register routes.
export const FONTS = Object.freeze([
  ...pinnedFonts(
    resolvePackageDirectory(NOTO_PACKAGE, NOTO_SERIF_SC_VERSION),
    NOTO_SERIF_SC_FILES,
  ),
  ...pinnedFonts(
    resolvePackageDirectory(EB_PACKAGE, EB_GARAMOND_VERSION),
    EB_GARAMOND_FILES,
  ),
]);

const verified = new WeakMap();
const pending = new WeakMap();
const waiting = [];
let inFlight = 0;
async function inspectRequested(font) {
  if (inFlight >= 4) await new Promise((resolve) => waiting.push(resolve));
  else inFlight++;
  try {
    const file = await open(font.abs, "r");
    try {
      const info = await file.stat();
      if (
        !info.isFile() ||
        info.size !== font.size ||
        info.size < 48 ||
        info.size > MAX_FONT_BYTES
      )
        return null;
      // Read exactly the pinned size, even if the file grows concurrently.
      const bytes = Buffer.allocUnsafe(info.size);
      let pos = 0;
      while (pos < bytes.length) {
        const { bytesRead } = await file.read(
          bytes,
          pos,
          bytes.length - pos,
          pos,
        );
        if (!bytesRead) return null;
        pos += bytesRead;
      }
      if (
        bytes.readUInt32BE(0) !== 0x774f4632 ||
        bytes.readUInt32BE(8) !== info.size ||
        identity(await file.stat()) !== identity(info) ||
        '"' + createHash("sha256").update(bytes).digest("hex") + '"' !==
          font.etag
      )
        return null;
      verified.set(font, identity(info));
      return bytes;
    } finally {
      await file.close();
    }
  } finally {
    if (waiting.length) waiting.shift()();
    else inFlight--;
  }
}

function firstRead(font) {
  if (!pending.has(font)) {
    pending.set(
      font,
      inspectRequested(font).finally(() => pending.delete(font)),
    );
  }
  return pending.get(font);
}

function matchesIfNoneMatch(headerValue, font) {
  if (!headerValue) return false;
  const trimmed = headerValue.trim();
  if (trimmed === "*" || trimmed === font.etag || trimmed === font.weakEtag)
    return true;
  if (!trimmed.includes(",")) return false;
  for (const part of headerValue.split(",")) {
    const token = part.trim();
    if (token === "*" || token === font.etag || token === font.weakEtag)
      return true;
  }
  return false;
}

export async function serveFont(font, request) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: ALLOW_HEADERS });
  }
  let handle;
  try {
    const pinned = font.identity ?? verified.get(font);
    if (!pinned) {
      const bytes = await firstRead(font);
      if (!bytes) return new Response(null, { status: 404, headers: NO_STORE });
      if (matchesIfNoneMatch(request.headers.get("if-none-match"), font))
        return new Response(null, {
          status: 304,
          headers: font.notModifiedHeaders,
        });
      return new Response(request.method === "HEAD" ? null : bytes, {
        headers: {
          ...font.notModifiedHeaders,
          "content-length": String(bytes.length),
        },
      });
    }
    // Open before checking metadata; the same file descriptor supplies the body.
    // Never serve changed bytes using a previously pinned immutable cache key.
    handle = await open(font.abs, "r");
    const info = await handle.stat();
    if (!info.isFile() || identity(info) !== pinned)
      return new Response(null, { status: 404, headers: NO_STORE });
    if (matchesIfNoneMatch(request.headers.get("if-none-match"), font)) {
      return new Response(null, {
        status: 304,
        headers: font.notModifiedHeaders,
      });
    }
    const responseHeaders = {
      ...BASE_HEADERS,
      etag: font.etag,
      "content-length": String(info.size),
    };
    if (request.method === "HEAD")
      return new Response(null, { status: 200, headers: responseHeaders });
    const stream = handle.createReadStream({
      autoClose: true,
      start: 0,
      end: info.size - 1,
    });
    handle = undefined; // stream owns the descriptor
    stream.on("error", () => {
      stream.destroy();
    });
    return new Response(Readable.toWeb(stream), {
      status: 200,
      headers: responseHeaders,
    });
  } catch {
    return new Response(null, { status: 404, headers: NO_STORE });
  } finally {
    if (handle) await handle.close().catch(() => {});
  }
}

export function registerFontRoutes(ctx) {
  const available = new Set(FONTS.map((font) => font.route));
  const missing = [...NOTO_SERIF_SC_FILES, ...EB_GARAMOND_FILES]
    .filter((font) => !available.has(font.route))
    .map((font) => font.id);
  if (missing.length)
    ctx.logger?.warn?.(
      "claude-suite: font assets unavailable (%s); using CSS fallbacks. Reinstall dependencies and restart the host.",
      missing.join(", "),
    );
  ctx.inject(["webServer"], (webCtx) => {
    for (const font of FONTS) {
      webCtx.effect(
        () =>
          webCtx.webServer.register({
            kind: "exact",
            path: font.route,
            resource: (request) => serveFont(font, request),
          }),
        `claude-suite: font ${font.id}`,
      );
    }
  });

  // Exact Fetch routes use the Host's authenticated owner-only admission.
  // Keep public Web routes above for ordinary CSS font loading.
  ctx.inject(["connection"], (carrierCtx) => {
    for (const font of FONTS) {
      carrierCtx.effect(
        () =>
          carrierCtx.connection.fetch.register({
            path: "/api" + font.route,
            methods: ["GET", "HEAD"],
            requestBody: "buffered",
            fetch: (request) => serveFont(font, request),
          }),
        `claude-suite: carrier font ${font.id}`,
      );
    }
  });
}
