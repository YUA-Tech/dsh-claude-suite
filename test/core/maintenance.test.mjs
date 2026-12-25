import { useSessionRename } from "../../src/sidebar/components/useSessionRename.js";
import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "acorn";
import { matchPrivateFields } from "../../tools/build/privateBindings.mjs";
import { createTokenWriter } from "../../src/usage/tokenWriter.js";

test("private helper compilation matches names without depending on property order", () => {
  const match = (params, args) => {
    const [fn, call] = parse("function helper({" + params + "}){} helper({" + args + "})", {
      ecmaVersion: "latest",
    }).body;
    return matchPrivateFields(fn.params[0], call.expression.arguments[0]);
  };
  assert.deepEqual(match("rows, cancel", "cancel:()=>stop(),rows"), ["cancel", "rows"]);
  for (const [params, args] of [
    ["rows, cancel", "rows"],
    ["rows", "rows, rows"],
    ["rows", "...options"],
    ["rows = []", "rows"],
    ["rows", "rows: fetchRows()"],
    ["rows", "items"],
  ]) {
    assert.equal(match(params, args), null);
  }
});

function fixture() {
  let streaming = true,
    failures = 0,
    changes = 0,
    saves = 0;
  const records = [],
    jobs = new Map();
  const clock = {
    setTimeout(fn, delay) {
      jobs.set(fn, delay);
      return fn;
    },
    clearTimeout(fn) {
      jobs.delete(fn);
    },
  };
  const writer = createTokenWriter(
    {
      record(id, tokens) {
        records.push([id, tokens]);
        return true;
      },
      save() {
        saves++;
        return saves > failures;
      },
    },
    { isStreaming: () => streaming },
    () => changes++,
    clock,
  );
  return {
    writer,
    records,
    jobs,
    fail(count) {
      failures = count;
    },
    stop() {
      streaming = false;
      writer.onStream({ streaming });
    },
    snapshot: () => [changes, saves],
    tick(delay) {
      assert.equal(jobs.size, 1);
      const [[run, ms]] = jobs;
      assert.equal(ms, delay);
      jobs.delete(run);
      run();
    },
  };
}
test("usage coalesces cumulative totals, drops removed sessions and flushes on stream end", () => {
  const f = fixture();
  for (const count of [0, -1, Infinity, 2.5]) f.writer.queue("s", count);
  assert.equal(f.jobs.size, 0);
  for (const count of [4, 8, 5]) f.writer.queue("s", count);
  f.writer.queue("deleted", 10);
  f.writer.forget("deleted");
  f.tick(4000);
  assert.deepEqual(f.records, [["s", 8]]);
  assert.deepEqual(f.snapshot(), [1, 0]);
  f.stop();
  assert.deepEqual(f.snapshot(), [1, 1]);
  assert.equal(f.jobs.size, 0);
});
test("failed ledger writes retry at bounded intervals and teardown cannot reschedule", () => {
  const f = fixture();
  f.stop();
  f.fail(10);
  f.writer.queue("s", 14);
  for (const delay of [1500, 2000, 4000, 8000]) f.tick(delay);
  assert.deepEqual(f.snapshot(), [1, 4]);
  assert.equal(f.jobs.size, 0);
  f.writer.queue("s", 16);
  f.writer.dispose();
  f.writer.dispose();
  f.writer.queue("late", 18);
  assert.deepEqual(f.snapshot(), [1, 5]);
  assert.deepEqual(f.records, [
    ["s", 14],
    ["s", 16],
  ]);
  assert.equal(f.jobs.size, 0);
});

test("rename ignores duplicate submissions and an unmount before the session is ready", async () => {
  const pending = { current: false },
    mounted = { current: true },
    changes = [],
    calls = [];
  let finish;
  const ready = new Promise((resolve) => {
    finish = resolve;
  });
  const { submitRename_private: submit } = useSessionRename({
    React: { useEffect() {} },
    rename: { id: "s", value: " New " },
    renamePendingRef: pending,
    mountedRef: mounted,
    getSessions: () => ({
      using: (_id, _options, callback) =>
        callback({ ready, binding: { session: { rename: (title) => calls.push(title) } } }),
    }),
    setRename: (update) => changes.push(update({ id: "s" })),
    doc: { activeElement: {} },
    sidebarRef: { current: null },
  });
  const first = submit();
  await submit();
  assert.equal(pending.current, true);
  mounted.current = false;
  finish();
  await first;
  assert.deepEqual(changes, [{ id: "s", busy: true, error: null }]);
  assert.deepEqual(calls, []);
  assert.equal(pending.current, false);
});
