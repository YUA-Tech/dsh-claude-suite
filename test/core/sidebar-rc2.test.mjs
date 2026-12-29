import test from "node:test";
import assert from "node:assert/strict";
import { readSearchPage } from "../../src/sidebar/components/contentSearch.js";
import { useSidebarRows } from "../../src/sidebar/components/useSidebarRows.js";
import { compareSidebarRows } from "../../src/sidebar/components.js";
import storage from "../../src/sidebar/storage.js";

const hit = id => ({ sessionId: id, snippet: "Sample " + id, field: "assistant" });
const done = { type: "done", available: true, complete: true };

test("RC2 streaming search scopes archives and merges continuation pages by session ID", async () => {
  for (const [archive, expected] of [["hide", "exclude"], ["show", "include"], ["only", "only"]]) {
    const { signal } = new AbortController();
    const service = {
      async *searchStream(request, actualSignal) {
        assert.equal(actualSignal, signal);
        assert.equal(request.query, "sample");
        assert.equal(request.archived, expected);
        if (request.continuation) {
          assert.equal(request.expanded, true);
          assert.deepEqual(request.seen, ["a"]);
          yield { type: "matches", items: [hit("a"), hit("b")] };
          yield done;
        } else {
          yield { type: "matches", items: [hit("a"), hit("a")] };
          yield { ...done, hasMore: true };
        }
      },
    };
    const results = [];
    const run = previous => readSearchPage(service, "sample", archive, signal, previous,
      (hits, status) => results.push({ hits, status }));
    await run();
    assert.equal(results.at(-1).status, "searchMore");
    const first = results.at(-1).hits;
    await run(first);
    assert.equal(first.size, 1);
    assert.deepEqual([...results.at(-1).hits.keys()], ["a", "b"]);
    assert.equal(results.at(-1).status, "");
  }
});

test("cancelled RC2 queries cannot publish delayed batches", async () => {
  const controller = new AbortController();
  const service = { async *searchStream() {
    controller.abort();
    yield { type: "matches", items: [hit("old")] };
  } };
  await readSearchPage(service, "x", "only", controller.signal, null, assert.fail);
});

test("only an incomplete indexing run requests a refresh", async () => {
  for (const [frame, status, retry] of [
    [{ available: false }, "searchLocal", false],
    [{ complete: false, progress: { state: "indexing" } }, "searchPartial", true],
    [{ complete: false, progress: { state: "settled" } }, "searchPartial", false],
    [{ complete: false, progress: { state: "failed" } }, "searchPartial", false],
  ]) {
    const service = { async *searchStream(request) {
      assert.equal(request.continuation, true);
      yield { ...done, ...frame };
    } };
    let seen;
    const again = await readSearchPage(service, "x", "hide", new AbortController().signal, null,
      (_, next) => { seen = next; }, true);
    assert.equal(again, retry);
    assert.equal(seen, status);
  }
});

const fixture = (overrides = {}) => {
  const byId = {
    a: { title: "A", projectionValues: { workingDirectory: "D:/checkout" } },
    b: { title: "B" },
    c: { title: "C" },
    s: { origin: "side", parentId: "a", retainedBy: { mainView: 1 } },
    sub: { origin: "subagent", parentId: "s" },
    draft: { blank: true },
  };
  return useSidebarRows({
    ...storage(), compareSidebarRows, asMs: Number,
    React: { useMemo: fn => fn(), useEffect() {} },
    sessionsSnapshot: { ids: Object.keys(byId), byId, phase: "ready" },
    workspaceItems: [
      { workspaceId: "one", path: "D:/repo", title: "Docs", sessionIds: ["a", "b"] },
      { workspaceId: "two", path: "D:/repo", title: "Demo", sessionIds: ["c"] },
    ],
    pinnedIds: ["a"], archivedIds: ["b"], manualOrder: [], workspaceOrder: [],
    translate: k => k, searchText: "", view: "tree", archiveFilter: "hide",
    workspaceFilter: "all", folds: new Set(), now: Date.now(), ...overrides,
  });
};
test("scope counts ignore hidden origins, preserve duplicate root workspaces and follow active side conversations", () => {
  const all = fixture();
  assert.equal(all.activeSessionId_private, "a");
  assert.deepEqual(all.counts_private, { hide: 2, show: 3, only: 1 });
  assert.equal(all.groups_private.filter(g => g.project).length, 2);
  assert.deepEqual(fixture({ workspaceFilter: "workspace:one", archiveFilter: "only" }).visibleRows_private.map(r => r.id), ["b"]);
  assert.deepEqual(fixture({ workspaceFilter: "workspace:two" }).counts_private, { hide: 1, show: 1, only: 0 });
});

test("search includes projected checkout, scope and content, never stray or filtered hits", () => {
  assert.deepEqual(fixture({ searchText: "Checkout" }).visibleRows_private.map(r => r.id), ["a"]);
  const result = fixture({
    contentHits: new Map(["a", "b", "c", "s", "sub", "missing"].map(id => [id, hit(id)])),
    searchText: "sample", workspaceFilter: "workspace:one",
  });
  assert.deepEqual(result.visibleRows_private.map(r => [r.id, r.excerpt]), [["a", "Sample a"]]);
});
