import { lstat, readdir, rmdir, unlink } from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  normalize,
  relative,
  sep,
} from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const LOG_RE = /^session(?:\.v[1-9][0-9]*)?\.jsonl(?:\.zstd)?$/u;
const TEMP_RE =
  /^session(?:\.migration\.[0-9a-f]{16}(?:\.jsonl(?:\.zstd)?)?|(?:\.v[1-9][0-9]*)?\.jsonl(?:\.zstd)?\.[0-9a-f]{12})\.tmp$/u;
// Antivirus scanners and indexers can hold a file for a few seconds on Windows.
const UNLINK_RETRY_MS = Object.freeze([25, 75, 150, 300, 600, 1000, 1500]);
const LOCK_NAME = "session.lock";
const MAX_CHILD_SCAN = 5000;
const CHILD_SCAN_CONCURRENCY = 8;

// `code` lets the UI explain why a session cannot be deleted from here.
class UnsupportedArtifact extends Error {
  constructor(message, code = "format") {
    super(message);
    this.code = code;
  }
}

class PartialDeletion extends Error {
  constructor(removed, remaining = 0) {
    super("partial deletion");
    this.removed = removed;
    this.remaining = remaining;
  }
}

function encodeId(id) {
  if (id === "." || id === "..") return id.replace(/\./g, "~002E");
  return id.replace(
    /[^A-Za-z0-9._-]/g,
    (char) =>
      `~${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`,
  );
}

async function resolveArtifact(persistence, snapshot, id, signal, options = {}) {
  if (
    snapshot.header?.id !== id ||
    (isDependentSession(snapshot.header) && !options.allowDependent)
  ) {
    throw new UnsupportedArtifact("unexpected session header", "header");
  }
  const location = snapshot.location;
  if (location == null && snapshot.sizeBytes > 0)
    throw new UnsupportedArtifact("materialized log lacks a public location", "location");
  if (location == null) return undefined;
  return verifyDirectory(persistence.directoryRoot, location, id);
}

async function verifyDirectory(root, location, id) {
  const rawPath = location.path;
  if (
    location.kind !== "jsonl" ||
    typeof rawPath !== "string" ||
    !isAbsolute(rawPath) ||
    !LOG_RE.test(basename(rawPath))
  ) {
    throw new UnsupportedArtifact("unexpected session artifact", "location");
  }

  if (rawPath.split(/[\\/]/).some((part) => part === ".." || part === ".")) {
    throw new UnsupportedArtifact("ambiguous artifact path", "path");
  }
  const path = normalize(rawPath);
  const directory = dirname(path);
  const project = dirname(directory);
  const fromRoot = relative(root, path);
  const parts = fromRoot.split(sep);
  if (
    parts.length !== 3 ||
    parts[0] === ".." ||
    isAbsolute(fromRoot) ||
    parts[1] !== encodeId(id)
  ) {
    throw new UnsupportedArtifact(
      "artifact is outside its owned session directory",
      "path",
    );
  }

  const [projectStat, directoryStat, lockStat] = await Promise.all([
    lstat(project),
    lstat(directory),
    lstat(join(directory, "session.lock")).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    }),
  ]);
  if (
    !projectStat.isDirectory() ||
    !directoryStat.isDirectory() ||
    (lockStat && (!lockStat.isFile() || lockStat.nlink !== 1))
  ) {
    throw new UnsupportedArtifact(
      "session storage contains an unexpected file or link",
      "links",
    );
  }
  return path;
}

async function readGenerations(path) {
  const directory = dirname(path);
  const primary = basename(path);
  const entries = await readdir(directory, { withFileTypes: true });
  const logs = [];
  const temps = [];

  for (const entry of entries) {
    if (LOG_RE.test(entry.name)) {
      if (!entry.isFile())
        throw new UnsupportedArtifact("unexpected session log generations", "links");
      logs.push(join(directory, entry.name));
    } else if (TEMP_RE.test(entry.name) && entry.isFile()) {
      temps.push(join(directory, entry.name));
    }
  }
  if (!logs.includes(join(directory, primary)))
    throw new UnsupportedArtifact("missing primary session log", "generations");
  // Keep the selected generation readable until the earlier generations are gone.
  const identities = new Map();
  for (const log of logs) {
    const info = await lstat(log, { bigint: true });
    if (!info.isFile() || info.nlink !== 1n)
      throw new UnsupportedArtifact("unexpected log link", "links");
    identities.set(log, info);
  }
  return { logs: [...logs.filter((log) => log !== path), path], temps, identities };
}

async function pinDirectory(root, directory) {
  // Recheck directory identities near each unlink. Path-based unlink is not atomic with this check.
  const paths = [root, dirname(directory), directory];
  const readIdentity = async () => {
    const stats = await Promise.all(
      paths.map((path) => lstat(path, { bigint: true })),
    );
    if (stats.some((stat) => !stat.isDirectory())) {
      throw new UnsupportedArtifact("unexpected session directory or link", "links");
    }
    return stats;
  };
  const original = await readIdentity();
  return async () => {
    const current = await readIdentity();
    if (
      current.some(
        (stat, index) =>
          stat.dev !== original[index].dev || stat.ino !== original[index].ino,
      )
    ) {
      throw new UnsupportedArtifact(
        "session directory changed during deletion",
        "changed",
      );
    }
  };
}

function fileInUse(error) {
  return (
    error?.code === "EBUSY" ||
    error?.code === "ETXTBSY" ||
    (process.platform === "win32" &&
      (error?.code === "EPERM" || error?.code === "EACCES"))
  );
}

async function unlinkGenerations(
  { logs, temps, identities },
  logger,
  checkDirectory,
  beforeCommit,
  { retryDelays = UNLINK_RETRY_MS, signal } = {},
) {
  let removed = 0;
  const remaining = () => logs.length - removed;
  try {
    for (const log of logs) {
      for (let attempt = 0; ; attempt += 1) {
        await checkDirectory();
        const original = identities.get(log);
        let current;
        try {
          current = await lstat(log, { bigint: true });
        } catch (error) {
          // Already gone (for example a concurrent cleanup): nothing to unlink.
          if (error.code === "ENOENT") break;
          throw error;
        }
        if (!current.isFile() || current.nlink !== 1n ||
            current.dev !== original.dev || current.ino !== original.ino ||
            current.size !== original.size || current.ctimeNs !== original.ctimeNs) {
          if (removed) throw new PartialDeletion(removed, remaining());
          return { ok: false, reason: "session-changed" };
        }
        // Cancellation is honored until the first successful unlink.
        const blocked = removed === 0 && beforeCommit();
        if (blocked) return blocked;
        try {
          await unlink(log);
          removed += 1;
          break;
        } catch (error) {
          if (error.code === "ENOENT") break;
          if (!fileInUse(error) || attempt >= retryDelays.length)
            throw error;
          // Before the first commit a cancelled request may stop waiting.
          if (removed === 0 && signal?.aborted) return beforeCommit() || { ok: false, reason: "cancelled" };
          await delay(retryDelays[attempt]);
        }
      }
    }
  } catch (error) {
    if (removed > 0 && !(error instanceof PartialDeletion))
      throw new PartialDeletion(removed, remaining());
    throw error;
  }

  for (const temp of temps) {
    try {
      await checkDirectory();
    } catch (error) {
      if (removed > 0) throw new PartialDeletion(removed, 0);
      throw error;
    }
    try {
      await unlink(temp);
    } catch (error) {
      if (error.code !== "ENOENT")
        logger?.warn?.(
          "claude-suite: migration temp cleanup failed: %s",
          error,
        );
    }
  }
  return null;
}

// Remove the session directory once nothing but its lock file is left. Must run
// while the delete lease is still held. Unknown files are never touched, and
// every failure just leaves the directory in place.
async function pruneDirectory(directory, checkDirectory, { removeLock = true, logger } = {}) {
  try {
    await checkDirectory();
    let entries = await readdir(directory, { withFileTypes: true });
    const others = entries.filter((entry) => entry.name !== LOCK_NAME);
    if (others.length) return { leftover: others.length };
    const lock = entries.find((entry) => entry.name === LOCK_NAME);
    if (lock) {
      if (!removeLock || !lock.isFile()) return { leftover: 1 };
      const info = await lstat(join(directory, LOCK_NAME));
      if (!info.isFile() || info.nlink !== 1) return { leftover: 1 };
      await checkDirectory();
      await unlink(join(directory, LOCK_NAME));
    }
    await rmdir(directory);
    return { leftover: 0, pruned: true };
  } catch (error) {
    if (error?.code !== "ENOENT")
      logger?.warn?.("claude-suite: session directory cleanup skipped: %s", error);
    return { leftover: error?.code === "ENOENT" ? 0 : 1 };
  }
}

function decodeId(name) {
  // Inverse of encodeId; encodeId escapes UTF-16 code units, so decode the same way.
  if (/~(?![0-9A-F]{4})/u.test(name)) return undefined;
  return name.replace(/~([0-9A-F]{4})/gu, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
}

const isDependentSession = (header) => header?.origin === "subagent" || header?.origin === "side";

const defaultParentOf = (header) =>
  header?.parentSession ??
  header?.parentSessionId ??
  header?.parentId ??
  (typeof header?.parent === "string" ? header.parent : header?.parent?.id);

function indexListedChildren(snapshots, parentOf = defaultParentOf) {
  if (!Array.isArray(snapshots)) throw Error("Invalid session listing");
  const byParent = new Map();
  for (const {header} of snapshots) {
    if (!isDependentSession(header)) continue;
    const parent = parentOf(header);
    if (typeof parent !== "string" || !parent) continue;
    if (!byParent.has(parent)) byParent.set(parent, []);
    byParent.get(parent).push(header.id);
  }
  return byParent;
}

// Fallback for stores without the public list API. Incomplete scans still block deletion.
async function scanChildren(persistence, project, signal, parentOf = defaultParentOf) {
  const entries = (await readdir(project, { withFileTypes: true }))
    .filter(entry => entry.isDirectory());
  if (entries.length > MAX_CHILD_SCAN) throw Error("Project scan limit exceeded");
  const byParent = new Map();
  let next = 0;
  async function worker() {
    while (next < entries.length) {
      signal?.throwIfAborted();
      const name = entries[next++].name;
      const childId = decodeId(name);
      if (!childId || encodeId(childId) !== name) continue;
      const snapshot = await persistence.stat(childId, { signal });
      if (!snapshot) continue;
      const header = snapshot.header;
      if (!header || header.id !== childId) throw Error("Invalid session header");
      if (!isDependentSession(header)) continue;
      const parent = parentOf(header);
      if (typeof parent !== "string" || !parent) throw Error("Unknown parent session");
      if (!byParent.has(parent)) byParent.set(parent, []);
      byParent.get(parent).push(childId);
    }
  }
  await Promise.all(Array.from({length: CHILD_SCAN_CONCURRENCY}, worker));
  return byParent;
}

export {
  UnsupportedArtifact,
  PartialDeletion,
  resolveArtifact,
  readGenerations,
  pinDirectory,
  fileInUse,
  unlinkGenerations,
  pruneDirectory,
  scanChildren,
  isDependentSession,
  indexListedChildren,
  defaultParentOf,
  decodeId,
  encodeId,
  UNLINK_RETRY_MS,
};
