import { jsonlBackend } from "./jsonl-backend.js";
import { closeIdleSession } from "./session-lifecycle.js";
import { dirname } from "node:path";
import {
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
} from "./artifacts.js";
import { cleanRegistry } from "./registry.js";
import {
  MAX_BODY_BYTES,
  isJsonContentType,
  jsonReply,
  readBoundedBody,
  withTimeout,
} from "./http.js";

const ROUTE = "/api/claude-suite/session-delete";
const ID_RE = /^[^\u0000-\u001f\u007f/\\]{1,256}$/u;
const failure = (reason, details) => ({ ok: false, reason, ...details });
// The client gives up after 30 s. Stop starting new work a little earlier so the
// reply still reports what happened (cancellation is only honored before the first unlink).
const SERVER_DEADLINE_MS = 25000;
const MAX_DESCENDANTS = 5000;

function withDeadline(signal, ms) {
  if (!ms || ms <= 0) return { signal, expired: () => false, dispose() {} };
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort(signal.reason);
  if (signal?.aborted) controller.abort(signal.reason);
  else signal?.addEventListener?.("abort", onAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("deadline"));
  }, ms);
  timer.unref?.();
  return {
    signal: controller.signal,
    expired: () => timedOut && !signal?.aborted,
    dispose() {
      clearTimeout(timer);
      signal?.removeEventListener?.("abort", onAbort);
    },
  };
}

export function installSessionDelete(ctx, options = {}) {
  const { deadlineMs = SERVER_DEADLINE_MS } = options;
  const pending = new Set();
  // A future documented host operation can take ownership of the entire
  // deletion, including descendants. Never fall through after a host refusal.
  const provider = options.deletionProvider;
  function available() {
    try {
      if (provider) return typeof provider.remove === "function" &&
        typeof provider.available === "function" && provider.available(ctx) === true;
      return !!jsonlBackend(ctx.sessionPersistence);
    } catch {
      return false;
    }
  }
  // The host's exact Fetch dispatcher admits only authenticated owner peers.
  return ctx.connection.fetch.register({
    path: ROUTE,
    methods: ["POST"],
    requestBody: "streaming",
    async fetch(request) {
      if (request.method !== "POST")
        return jsonReply(failure("bad-request"), 405);
      if (!isJsonContentType(request))
        return jsonReply(failure("bad-request"), 415);
      if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
        return jsonReply(failure("bad-request"), 413);
      }

      let id;
      try {
        const body = await readBoundedBody(request, MAX_BODY_BYTES);
        if (body === null) return jsonReply(failure("bad-request"), 413);
        const payload = JSON.parse(body);
        if (payload?.operation === "capabilities")
          return jsonReply({permanentDelete: available()});
        if (payload?.operation !== undefined) return jsonReply(failure("bad-request"), 400);
        id = payload?.sessionId;
      } catch {
        return jsonReply(failure("bad-request"), 400);
      }

      if (request.signal?.aborted)
        return jsonReply(failure("bad-request"), 400);
      if (typeof id !== "string" || !ID_RE.test(id))
        return jsonReply(failure("bad-request"), 400);
      if (pending.has(id)) return jsonReply(failure("busy"));

      pending.add(id);
      const state = { closed: false, removedChildIds: [] };
      const deadline = withDeadline(request.signal, deadlineMs);
      // An idle session that was already closed stays closed after a later failure,
      // so tell the client; it can offer to reopen what the person was looking at.
      const tag = (result) => {
        if (state.removedChildIds.length) result = { ...result, removedChildIds: state.removedChildIds };
        if (result.ok) return result;
        const next =
          result.reason === "cancelled" && deadline.expired()
            ? { ...result, reason: "timeout" }
            : result;
        return state.closed ? { ...next, closed: true } : next;
      };
      try {
        return jsonReply(
          tag(provider
            ? available() ? await provider.remove(ctx, id, deadline.signal) : failure("unsupported-artifact")
            : await deleteSession(ctx, id, deadline.signal, options, state)),
        );
      } catch (error) {
        if (error?.name === "SessionAlreadyOwnedError")
          return jsonReply(tag(failure("writer-held")));
        if (error instanceof UnsupportedArtifact)
          return jsonReply(
            tag(failure("unsupported-artifact", { detail: error.code })),
          );
        if (error instanceof PartialDeletion)
          return jsonReply(
            tag(
              failure("partial", {
                removed: error.removed,
                remaining: error.remaining,
              }),
            ),
          );
        if (request.signal?.aborted) return jsonReply(tag(failure("cancelled")));
        // A persistence abort raised by the server's own deadline is a timeout.
        if (deadline.expired()) return jsonReply(tag(failure("cancelled")));
        if (fileInUse(error)) return jsonReply(tag(failure("file-in-use")));
        ctx.logger?.warn?.(
          "claude-suite: deletion of %s failed: %s",
          id,
          error,
        );
        return jsonReply(tag(failure("failed")));
      } finally {
        deadline.dispose();
        pending.delete(id);
      }
    },
  });
}

// Validate known sub-agent and side sessions before closing or removing any log.
// Delete descendants before their parent.
async function deleteSession(ctx, id, signal, options, state) {
  const backend = jsonlBackend(ctx.sessionPersistence);
  if (!backend) return failure("unsupported-artifact");
  options = { ...options, backend };
  let descendants;
  try {
    descendants = await findChildren(ctx, id, signal, options);
  } catch (error) {
    if (signal?.aborted) return failure("cancelled");
    if (error instanceof UnsupportedArtifact) throw error;
    ctx.logger?.warn?.("claude-suite: descendant lookup failed for %s", id, error);
    return failure("child-lookup-failed");
  }
  const childOptions = ({ parent }) => ({ ...options, allowDependent: true, expectedParent: parent });
  for (const descendant of descendants) {
    const { id: child } = descendant;
    const checked = await deleteOne(ctx, child, signal, { ...childOptions(descendant), preflightOnly: true }, state);
    if (!checked.ok) return { ...checked, child };
  }
  const checked = await deleteOne(ctx, id, signal, { ...options, preflightOnly: true }, state);
  if (!checked.ok) return checked;

  let removedChildren = 0;
  let leftover = 0;
  for (const descendant of descendants) {
    const { id: child } = descendant;
    const result = await deleteOne(ctx, child, signal, childOptions(descendant), state);
    if (!result.ok) return { ...result, child, removedChildren };
    state.removedChildIds.push(child);
    removedChildren += result.alreadyGone ? 0 : 1;
    leftover += result.leftover ?? 0;
  }
  const result = await deleteOne(ctx, id, signal, options, state);
  if (!result.ok) return removedChildren ? { ...result, removedChildren } : result;
  leftover += result.leftover ?? 0;
  const { leftover: _own, ...rest } = result;
  return {
    ...rest,
    ...(removedChildren ? { children: removedChildren } : {}),
    ...(leftover ? { leftover } : {}),
  };
}

async function findChildren(ctx, rootId, signal, options) {
  const { backend, resolveChildren, parentOf } = options;
  const projects = new Map();
  const useList = !resolveChildren && !backend.listChildren && Boolean(backend.list);
  const listedChildren = useList
    ? indexListedChildren(await backend.list({ signal }), parentOf)
    : null;
  const parents = new Map();
  async function directChildren(id) {
    if (resolveChildren) return resolveChildren(ctx, id, { signal });
    if (backend.listChildren) return backend.listChildren(id, { signal });
    if (listedChildren) return listedChildren.get(id) ?? [];
    const snapshot = await backend.stat(id, { signal });
    if (!snapshot) return [];
    const path = await resolveArtifact(backend, snapshot, id, signal, { allowDependent: id !== rootId });
    if (!path) return [];
    const project = dirname(dirname(path));
    if (!projects.has(project))
      projects.set(project, await scanChildren(backend, project, signal, parentOf));
    return projects.get(project).get(id) ?? [];
  }

  // Reverse breadth-first order puts every descendant before its parent.
  const queue = [rootId], seen = new Set(queue);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    signal?.throwIfAborted();
    const children = await directChildren(queue[cursor]);
    if (!Array.isArray(children)) throw Error("Invalid child list");
    for (const child of children) {
      if (typeof child !== "string" || !ID_RE.test(child) || seen.has(child))
        throw Error("Invalid or repeated child");
      if (queue.length > MAX_DESCENDANTS) throw Error("Descendant limit exceeded");
      seen.add(child);
      parents.set(child, queue[cursor]);
      queue.push(child);
    }
  }
  const verifyParent = !resolveChildren && !backend.listChildren;
  return queue.slice(1).reverse().map(id => ({ id, parent: verifyParent ? parents.get(id) : undefined }));
}

async function deleteOne(ctx, id, signal, options, state) {
  const { resolveIdleClose, allowDependent, preflightOnly, expectedParent, parentOf = defaultParentOf } = options;
  const artifactOptions = { allowDependent };
  const matchesParent = (snapshot) => expectedParent === undefined ||
    (isDependentSession(snapshot?.header) && parentOf(snapshot.header) === expectedParent);
  const persistence = options.backend;
  const stat = () => persistence.stat(id, { signal });
  const existing = await stat();
  if (signal?.aborted) return failure("cancelled");
  if (existing && !matchesParent(existing)) return failure("child-lookup-failed");
  const createdAt = existing?.header?.createdAt;
  const existingPath =
    existing && (await resolveArtifact(persistence, existing, id, signal, artifactOptions));
  if (signal?.aborted) return failure("cancelled");

  const active = await inspectActivity(ctx, id);
  if (active) return active;
  if (signal?.aborted) return failure("cancelled");

  const session = ctx.sessions.get(id);
  const agent = ctx.agents.get(id);
  const attached = Boolean(agent || session);
  if (isDependentSession(session?.header) && !allowDependent)
    return failure("unsupported-artifact");
  if (attached) {
    if (agent?.status === "running") return failure("session-running");
    // Do not shut down an idle writer if its persisted log cannot be located.
    if (existing && !existingPath && (existing.sizeBytes ?? 0) !== 0)
      return failure("unsupported-artifact");
  }
  // Validate the on-disk layout before anything irreversible happens. Closing an
  // idle session is visible to the person (it may be the one they are reading), so
  // every failure that can be foreseen must surface before the close.
  if (existingPath) {
    try {
      const checkEarly = await pinDirectory(persistence.directoryRoot, dirname(existingPath));
      await readGenerations(existingPath);
      await checkEarly();
    } catch (error) {
      // A pending session has no files yet; closing it is what materializes them.
      const pending =
        error?.code === "ENOENT" ||
        (error instanceof UnsupportedArtifact && existing.sizeBytes === 0);
      if (!pending) throw error;
    }
  }
  if (signal?.aborted) return failure("cancelled");
  if (preflightOnly) return { ok: true, preflight: true };
  if (attached) {
    const closed = await closeIdleSession(ctx, {id, agent, session, signal}, resolveIdleClose);
    if (!allowDependent && !ctx.agents.get(id) && !ctx.sessions.get(id)) state.closed = true;
    if (!closed) return failure(signal?.aborted ? "cancelled" : "session-open");
    if (signal?.aborted) return failure("cancelled");
    if (ctx.agents.get(id) || ctx.sessions.get(id))
      return failure("session-open");
  }

  // An idle close can materialize a previously pending session.
  const refresh = attached || !existing;
  const stored = refresh ? await stat() : existing;
  if (signal?.aborted) return failure("cancelled");
  const reopened = liveBlocker(ctx, id);
  if (reopened) return reopened;
  if (stored && !matchesParent(stored)) return failure("child-lookup-failed");
  if (!stored) {
    await cleanRegistry(ctx, id, liveBlocker);
    return { ok: true, alreadyGone: !session };
  }
  const path = refresh
    ? await resolveArtifact(persistence, stored, id, signal, artifactOptions)
    : existingPath;
  if (existing && stored.header?.createdAt !== createdAt)
    return failure("session-changed");
  if (!path) return failure("unsupported-artifact");
  const directory = dirname(path);
  const checkDirectory = await pinDirectory(persistence.directoryRoot, directory);
  if (signal?.aborted) return failure("cancelled");
  const leasedCwd = stored.header.cwd;
  const size = stored.sizeBytes;
  const revision = stored.revision;
  const timestamp = stored.header.createdAt;
  const lease = await persistence.lock(id, signal);
  if (typeof lease?.release !== "function") return failure("writer-held");
  let latest;
  let cleanup;
  try {
    if (signal?.aborted) return failure("cancelled");

    // A writer may have published a newer generation before we acquired the lock.
    latest = await stat();
    let paths;
    if (latest && !matchesParent(latest)) return failure("child-lookup-failed");
    if (latest) {
      const latestPath = await resolveArtifact(persistence, latest, id, signal, artifactOptions);
      if (
        !latestPath ||
        dirname(latestPath) !== directory ||
        latest.header.cwd !== leasedCwd
      )
        return failure("unsupported-artifact");
      if (
        latestPath !== path ||
        latest.header.createdAt !== timestamp ||
        latest.sizeBytes !== size || latest.revision !== revision
      ) return failure("session-changed");
      await checkDirectory();
      paths = await readGenerations(latestPath);
    }
    if (signal?.aborted) return failure("cancelled");
    const activity = await inspectActivity(ctx, id);
    if (signal?.aborted) return failure("cancelled");
    if (activity) return activity;
    const activeAgain = liveBlocker(ctx, id);
    if (activeAgain) return activeAgain;
    if (paths) {
      const blocked = await unlinkGenerations(
        paths,
        ctx.logger,
        checkDirectory,
        () => (signal?.aborted ? failure("cancelled") : liveBlocker(ctx, id)),
        { retryDelays: options.retryDelays, signal },
      );
      if (blocked) return blocked;
      // Nothing but the lock file should be left; remove the now-useless directory.
      cleanup = await pruneDirectory(directory, checkDirectory, {
        removeLock: options.pruneLockFile !== false,
        logger: ctx.logger,
      });
    }
  } finally {
    // Close the public handle on success, cancellation and failed revalidation.
    try {
      await lease.release();
    } catch (error) {
      ctx.logger?.warn?.(
        "claude-suite: delete lease release for %s failed: %s",
        id,
        error,
      );
    }
  }

  // The lease release may allow a new session with the same id to open.
  // Never detach that new live session from its workspace/pins.
  await cleanRegistry(ctx, id, liveBlocker);
  return {
    ok: true,
    alreadyGone: !latest,
    ...(cleanup?.leftover ? { leftover: cleanup.leftover } : {}),
  };
}

function liveBlocker(ctx, id) {
  const agent = ctx.agents.get(id);
  if (agent?.status === "running") return failure("session-running");
  if (agent || ctx.sessions.get(id)) return failure("session-open");
  return null;
}

async function inspectActivity(ctx, sessionId) {
  try {
    const activity = await withTimeout(
      ctx.waterfall("workspace/session-activity", { sessionId }, () =>
        Promise.resolve([]),
      ),
    );
    if (!Array.isArray(activity)) return failure("activity-check-failed");
    if (activity.length) {
      const kinds = [
        ...new Set(
          activity.map((entry) =>
            typeof entry?.kind === "string" ? entry.kind : "unknown",
          ),
        ),
      ];
      return failure("session-active", { kinds });
    }
  } catch (error) {
    ctx.logger?.warn?.(
      "claude-suite: activity check for %s failed: %s",
      sessionId,
      error,
    );
    return failure("activity-check-failed");
  }
  return null;
}
