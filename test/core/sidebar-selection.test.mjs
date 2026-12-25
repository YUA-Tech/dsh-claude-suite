import test from "node:test";
import assert from "node:assert/strict";
import { selectionTransition } from "../../src/sidebar/selection.js";

test("rail remount paints immediately and a selection change scans once", () => {
  let scans = 0;
  const state = {};
  const rows = ["a","b"].map(id => ({getAttribute: () => id}));
  const mount = () => ({get children() { scans++; return rows; }});
  const select = (list, id) => selectionTransition(state, list, {}, id, false, () => 1,
    "layout", "normal", () => { state.animation = null; });
  let list;
  for (let i = 0; i < 10; i++) {
    assert.equal(select(null, null), null);
    list = mount();
    assert.equal(select(list, "a"), null);
    assert.equal(select(list, "a"), null);
  }
  assert.equal(scans, 0);
  assert.deepEqual(select(list, "b"), {source: rows[0], target: rows[1], scale: 1});
  assert.equal(scans, 1);
});
