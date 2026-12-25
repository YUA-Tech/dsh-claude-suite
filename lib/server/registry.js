import { withTimeout } from "./http.js";

const DETACH_LIMIT = 4;

async function detachWorkspaces(registry, id, canRun, warn) {
  const workspaces = await registry.list();
  if (!canRun()) return;
  const iterator = workspaces[Symbol.iterator]();
  async function worker() {
    while (canRun()) {
      const { value: workspace, done } = iterator.next();
      if (done) return;
      try {
        if (workspace.sessionIds?.includes(id) && canRun())
          await workspace.detachSession(id);
      } catch (error) {
        warn(error);
      }
    }
  }
  const results = await Promise.allSettled(
    Array.from({ length: DETACH_LIMIT }, worker),
  );
  for (const result of results)
    if (result.status === "rejected") warn(result.reason);
}

export async function cleanRegistry(ctx, id, liveBlocker) {
  let expired = false;
  const canRun = () => !expired && !liveBlocker(ctx, id);
  const warn = (error) =>
    ctx.logger?.warn?.(
      "claude-suite: workspace cleanup for %s failed: %s",
      id,
      error,
    );
  const run = async (action) => {
    try {
      if (canRun()) await action();
    } catch (error) {
      warn(error);
    }
  };
  try {
    if (!canRun()) return;
    const registry = ctx.get("workspaceRegistry");
    if (!registry) return;
    await withTimeout(
      Promise.all([
        run(() => registry.unpinSession(id)),
        run(() => registry.unarchiveSession(id)),
        run(() => detachWorkspaces(registry, id, canRun, warn)),
      ]),
    );
  } catch (error) {
    warn(error);
  } finally {
    expired = true;
  }
}
