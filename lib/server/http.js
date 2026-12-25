export const MAX_BODY_BYTES = 4096;
export const DEFAULT_TIMEOUT_MS = 5000;

const NO_STORE_HEADERS = Object.freeze({
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
});

const UTF8_FATAL_DECODER = new TextDecoder("utf-8", { fatal: true });

export function jsonReply(value, status = 200) {
  return Response.json(value, { status, headers: NO_STORE_HEADERS });
}

export function isJsonContentType(request) {
  const raw = request.headers.get("content-type");
  if (!raw) return false;
  const semi = raw.indexOf(";");
  const mime = (semi === -1 ? raw : raw.slice(0, semi)).trim().toLowerCase();
  return mime === "application/json";
}

export function withTimeout(
  promise,
  ms = DEFAULT_TIMEOUT_MS,
  message = "session service timed out",
) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Read a streaming HTTP request body with strict byte & time limits.
 * Returns null if the body exceeds maxBytes; throws on abort/timeout/invalid UTF-8.
 */
export async function readBoundedBody(
  request,
  maxBytes = MAX_BODY_BYTES,
  timeoutMs = DEFAULT_TIMEOUT_MS,
) {
  if (request.signal?.aborted) throw new Error("request body cancelled");
  if (!request.body) return "";

  const reader = request.body.getReader();
  const buffer = new Uint8Array(maxBytes);
  let size = 0;
  let timedOut = false;
  const deadline = performance.now() + timeoutMs;

  const stop = () => {
    try {
      Promise.resolve(reader.cancel()).catch(() => {});
    } catch {}
  };
  const onAbort = () => stop();
  request.signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    stop();
  }, timeoutMs);

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (performance.now() >= deadline || request.signal?.aborted) {
        stop();
        throw new Error("request body cancelled");
      }
      if (done) break;
      if (!(value instanceof Uint8Array)) {
        stop();
        throw new TypeError("expected a byte stream");
      }
      if (value.byteLength > maxBytes - size) {
        stop();
        return null;
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
    if (timedOut || request.signal?.aborted)
      throw new Error("request body cancelled");
    return UTF8_FATAL_DECODER.decode(buffer.subarray(0, size));
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener("abort", onAbort);
    try {
      reader.releaseLock();
    } catch {}
  }
}
