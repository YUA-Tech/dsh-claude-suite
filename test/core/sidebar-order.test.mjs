import test from "node:test";
import assert from "node:assert/strict";
import { compareSidebarRows } from "../../src/sidebar/components.js";
import storage from "../../src/sidebar/storage.js";

test("current empty draft stays below pins and above history without changing manual order", () => {
  const rows = ["latest", "draft", "old", "pin", "archive"].map((id, i) => ({
    id, updatedAt: [99, 50, 1, 2, 100][i], blank: id === "draft",
    pinned: id === "pin" ? 0 : Infinity, isArchived: id === "archive",
  }));
  const order = manual => [...rows].sort((a,b) => compareSidebarRows(a,b,manual)).map(r => r.id);
  assert.deepEqual(order(), ["pin","draft","latest","old","archive"]);
  assert.deepEqual(order(new Map([["old",0],["latest",1],["draft",2]])),
    ["pin","draft","old","latest","archive"]);
  const { visibleSidebarSession } = storage();
  assert.equal(visibleSidebarSession(rows[1],"draft","old"),false);
  rows[1].blank = false;
  assert.deepEqual(order(), ["pin","latest","draft","old","archive"]);
});
