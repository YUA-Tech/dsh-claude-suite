import test from "node:test";
import assert from "node:assert/strict";
import { runSidebarBatch } from "../../src/sidebar/batch.js";
import storage from "../../src/sidebar/storage.js";

test("batch rechecks the active session, deduplicates and isolates failures", async () => {
  const ids = ["a", "a", "b", "c", "d"];
  const visibleById = new Map(ids.map((id) => [id, { id }]));
  let activeSessionId;
  const calls = [];
  const result = await runSidebarBatch({
    ids,
    kind: "archive",
    mounted: () => true,
    snapshot: () => ({ visibleById, activeSessionId }),
    eligible: storage().canBatch,
    async apply(kind, id) {
      calls.push(id);
      activeSessionId = "b";
      if (id === "c") throw Error("unavailable");
      return true;
    },
  });
  assert.deepEqual(calls, ["a", "c", "d"]);
  assert.deepEqual(result, { succeeded: 2, skipped: 1, failed: 1 });
});

test("workspace traversal keeps sibling order and respects collapsed parents", () => {
  const rows = ["/a", "/a/b", "/a/b/c", "/a/d", "/z"].map((path, id) => ({
    id,
    workspace: { path },
  }));
  const visible = storage().buildWorkspaceRows(rows, new Set([1]), true);
  assert.deepEqual(
    visible.map((row) => [row.id, row.depth]),
    [
      [0, 0],
      [1, 1],
      [3, 1],
      [4, 0],
    ],
  );
});

test("batch delete skips running, busy and the open session but accepts archived ones", () => {
  const { canBatch } = storage();
  assert.equal(canBatch({ id: "a" }, "delete", "open"), true);
  assert.equal(canBatch({ id: "a", isArchived: true }, "delete", "open"), true);
  assert.equal(canBatch({ id: "open" }, "delete", "open"), false);
  assert.equal(canBatch({ id: "a", running: true }, "delete", "open"), false);
  assert.equal(canBatch({ id: "a", blank: true }, "delete", "open"), false);
});
