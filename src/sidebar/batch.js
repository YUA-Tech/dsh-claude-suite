// Workspace operations share order-sensitive host state. Recheck eligibility after every await.
export async function runSidebarBatch({
  ids,
  kind,
  mounted,
  snapshot,
  eligible,
  apply,
}) {
  const result = { succeeded: 0, skipped: 0, failed: 0 };
  for (const id of new Set(ids)) {
    if (!mounted()) break;
    const { visibleById, activeSessionId } = snapshot();
    if (!eligible(visibleById.get(id), kind, activeSessionId)) {
      result.skipped++;
      continue;
    }
    try {
      if (await apply(kind, id)) result.succeeded++;
      else result.failed++;
    } catch {
      result.failed++;
    }
  }
  return result;
}
