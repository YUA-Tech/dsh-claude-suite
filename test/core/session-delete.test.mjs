import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readdirSync,
  symlinkSync,
  lstatSync,
  rmSync,
  unlinkSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installSessionDelete } from "../../lib/server/session-delete.js";
import { UNLINK_RETRY_MS } from "../../lib/server/artifacts.js";
import { readFileSync } from "node:fs";

const enc = (id) =>
  id.replace(
    /[^A-Za-z0-9._-]/g,
    (c) => `~${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`,
  );

const testRoots = new Set();
test.afterEach(() => {
  for (const root of testRoots) rmSync(root, { recursive: true, force: true });
  testRoots.clear();
});

function setup(id, files = ["session.jsonl"], options) {
  const root = mkdtempSync(join(tmpdir(), "csd-"));
  testRoots.add(root);
  const dir = join(root, "proj", enc(id));
  mkdirSync(dir, { recursive: true });
  for (const f of files) writeFileSync(join(dir, f), "x");
  const store = new Map([
    [
      id,
      {
        header: { id, cwd: "/w" },
        location: { kind: "jsonl", path: join(dir, "session.jsonl") },
      },
    ],
  ]);
  let handler;
  const emitted = [];
  const ctx = {
    logger: { warn() {} },
    connection: {
      fetch: {
        register: (o) => {
          handler = o.fetch;
          return () => {};
        },
      },
    },
    sessionPersistence: {
      config: {root},
      stat: async (i) => store.get(i) ?? null,
      open: async (id, access) => ({id, access, close: async () => {}}),
    },
    sessions: new Map(),
    agents: new Map(),
    waterfall: async (_n, _a, d) => d(),
    get: () => undefined,
    emit: (...a) => emitted.push(a),
  };
  installSessionDelete(ctx, options);
  return {
    ctx,
    dir,
    root,
    emitted,
    store,
    call: (body, ct = "application/json", signal) =>
      handler(
        new Request("http://x/api/claude-suite/session-delete", {
          method: "POST",
          headers: { "content-type": ct },
          body,
          signal,
        }),
      ),
  };
}
const json = async (r) => ({ status: r.status, body: await r.json() });

test("deletes all log generations and stray temp files, keeps unrelated files", async () => {
  const s = setup("abc", [
    "session.jsonl",
    "session.v2.jsonl",
    "session.jsonl.zstd",
    "session.jsonl.0123456789ab.tmp",
    "other.txt",
  ]);
  const r = await json(await s.call(JSON.stringify({ sessionId: "abc" })));
  // Unknown files are never deleted; they are reported so the UI can say so.
  assert.deepEqual(r.body, { ok: true, alreadyGone: false, leftover: 1 });
  assert.deepEqual(readdirSync(s.dir), ["other.txt"]);
  assert.deepEqual(s.emitted, []);
});

test("rejects malformed requests", async () => {
  const s = setup("abc");
  assert.equal((await json(await s.call("{}", "text/plain"))).status, 415);
  assert.equal(
    (await json(await s.call(JSON.stringify({ sessionId: "a".repeat(5000) }))))
      .status,
    413,
  );
  assert.equal((await json(await s.call("{nope"))).status, 400);
  assert.equal(
    (await json(await s.call(JSON.stringify({ sessionId: "../x" })))).status,
    400,
  );
  assert.equal(
    (await json(await s.call(JSON.stringify({ sessionId: 5 })))).status,
    400,
  );
  assert.equal(readdirSync(s.dir).length, 1);
});

function createLinkedGeneration(s, t) {
  try {
    symlinkSync(join(s.dir, "session.jsonl"), join(s.dir, "session.v3.jsonl"));
  } catch (error) {
    if (process.platform !== "win32" || error.code !== "EPERM") throw error;
    // Windows junctions are real filesystem links and need no developer privileges.
    const target = join(s.root, "linked-target");
    mkdirSync(target);
    writeFileSync(join(target, "session.jsonl"), "untouched");
    symlinkSync(target, join(s.dir, "session.v3.jsonl"), "junction");
    t.diagnostic(
      "Windows EPERM: checking a generation junction with an external sentinel",
    );
  }
}

test("refuses symlinked generations without deleting anything", async (t) => {
  const s = setup("sym");
  createLinkedGeneration(s, t);
  const link = join(s.dir, "session.v3.jsonl");
  assert.ok(lstatSync(link).isSymbolicLink());
  const r = await json(await s.call(JSON.stringify({ sessionId: "sym" })));
  assert.ok(lstatSync(link).isSymbolicLink());
  assert.equal(readFileSync(join(s.dir, "session.jsonl"), "utf8"), "x");
  assert.deepEqual(s.emitted, []);
  if (readdirSync(s.root).includes("linked-target"))
    assert.equal(
      readFileSync(join(link, "session.jsonl"), "utf8"),
      "untouched",
    );
  assert.equal(r.body.reason, "unsupported-artifact");
  assert.equal(readdirSync(s.dir).length, 2);
});

test("refuses a directory named like a transcript generation without touching any logs", async (t) => {
  const s = setup("logs", ["session.jsonl", "session.v2.jsonl"]);
  mkdirSync(join(s.dir, "session.v3.jsonl"));
  const { body } = await json(await s.call('{"sessionId":"logs"}'));
  assert.equal(body.reason, "unsupported-artifact");
  assert.deepEqual(readdirSync(s.dir).sort(), [
    "session.jsonl",
    "session.v2.jsonl",
    "session.v3.jsonl",
  ]);
});

test("accepts a host-encoded session ID containing non-BMP characters", async (t) => {
  const id = "会话-🗂";
  const s = setup(id);
  const { body } = await json(await s.call(JSON.stringify({ sessionId: id })));
  assert.deepEqual(body, { ok: true, alreadyGone: false });
  assert.equal(existsSync(s.dir), false, "the emptied session directory is removed");
});

test("refuses missing public locations without resolving private log paths", async () => {
  const s = setup("legacy");
  const snapshot = s.store.get("legacy");
  delete snapshot.location;
  snapshot.sizeBytes = 1;
  const { body } = await json(await s.call('{"sessionId":"legacy"}'));
  assert.equal(body.reason, "unsupported-artifact");
  assert.ok(existsSync(s.dir));
});

test("does not resolve an unmaterialized snapshot through the legacy storage path", async (t) => {
  const s = setup("pending");
  delete s.store.get("pending").location;
  s.ctx.sessionPersistence.findLog = async () => ({
    sourcePath: join(s.dir, "session.jsonl"),
  });
  const { body } = await json(await s.call('{"sessionId":"pending"}'));
  assert.equal(body.reason, "unsupported-artifact");
  assert.deepEqual(readdirSync(s.dir), ["session.jsonl"]);
  assert.deepEqual(s.emitted, []);
});

test("refuses a session directory reached through a junction or symlink", async (t) => {
  const s = setup("linked");
  const elsewhere = join(s.root, "other");
  mkdirSync(elsewhere);
  writeFileSync(join(elsewhere, "session.jsonl"), "keep");
  rmSync(s.dir, { recursive: true });
  symlinkSync(
    elsewhere,
    s.dir,
    process.platform === "win32" ? "junction" : "dir",
  );
  const { body } = await json(await s.call('{"sessionId":"linked"}'));
  assert.equal(body.reason, "unsupported-artifact");
  assert.deepEqual(readdirSync(elsewhere), ["session.jsonl"]);
});

test("reports a competing deletion as already gone once the host confirms absence under the lease", async (t) => {
  const s = setup("gone");
  let reads = 0;
  const stat = s.ctx.sessionPersistence.stat;
  s.ctx.sessionPersistence.stat = async (id) => {
    if (++reads === 1) {
      const snapshot = await stat(id);
      unlinkSync(snapshot.location.path);
      s.store.delete(id);
      return snapshot;
    }
    return stat(id);
  };
  const { body } = await json(await s.call('{"sessionId":"gone"}'));
  assert.deepEqual(body, { ok: true, alreadyGone: true });
  assert.deepEqual(s.emitted, []);
});

test("does not delete or notify if a new live session appears during the locked stat", async (t) => {
  const s = setup("reopen");
  const stat = s.ctx.sessionPersistence.stat;
  let held = false;
  s.ctx.sessionPersistence.open = async (id, access) => {
    held = true;
    return {
      id, access, close: () => {
        held = false;
      },
    };
  };
  s.ctx.sessionPersistence.stat = async (id) => {
    if (held) s.ctx.sessions.set(id, { header: { id } });
    return stat(id);
  };
  const { body } = await json(await s.call('{"sessionId":"reopen"}'));
  assert.equal(body.reason, "session-open");
  assert.equal(held, false);
  assert.deepEqual(readdirSync(s.dir), ["session.jsonl"]);
  assert.deepEqual(s.emitted, []);
});

test("cancels storage lookup without taking the writer lease", async (t) => {
  const s = setup("cancel");
  const controller = new AbortController();
  s.ctx.sessionPersistence.stat = async (_id, options) => {
    controller.abort();
    options?.signal?.throwIfAborted();
    throw new Error("The request signal was not passed to persistence");
  };
  s.ctx.sessionPersistence.open = () =>
    assert.fail("Cancelled lookup acquired a lease");
  const { body } = await json(
    await s.call(
      '{"sessionId":"cancel"}',
      "application/json",
      controller.signal,
    ),
  );
  assert.equal(body.reason, "cancelled");
  assert.deepEqual(readdirSync(s.dir), ["session.jsonl"]);
  assert.deepEqual(s.emitted, []);
});

test("runs independent registry cleanup even when workspace enumeration fails", async (t) => {
  const s = setup("cleanup");
  const pinned = new Set(["cleanup", "other"]);
  const archived = new Set(["cleanup"]);
  s.ctx.get = (key) =>
    key === "workspaceRegistry"
      ? {
          unpinSession: (id) => pinned.delete(id),
          unarchiveSession: (id) => archived.delete(id),
          list: () => {
            throw new Error("workspace list unavailable");
          },
        }
      : undefined;
  const { body } = await json(await s.call('{"sessionId":"cleanup"}'));
  assert.equal(body.ok, true);
  assert.deepEqual([...pinned], ["other"]);
  assert.deepEqual([...archived], []);
});

test("a workspace list that resolves after the cleanup deadline starts no late detach", async (t) => {
  const s = setup("late-cleanup");
  const setTimer = globalThis.setTimeout;
  t.mock.method(globalThis, "setTimeout", (fn, ms, ...args) =>
    setTimer(fn, ms === 5000 ? 20 : ms, ...args),
  );
  let resolveList;
  const detached = [];
  s.ctx.get = (key) =>
    key === "workspaceRegistry"
      ? {
          unpinSession() {},
          unarchiveSession() {},
          list: () =>
            new Promise((resolve) => {
              resolveList = resolve;
            }),
        }
      : undefined;
  assert.equal(
    (await json(await s.call('{"sessionId":"late-cleanup"}'))).body.ok,
    true,
  );
  resolveList([
    { sessionIds: ["late-cleanup"], detachSession: (id) => detached.push(id) },
  ]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(detached, []);
});

test("refuses running agents and active sessions", async () => {
  let s = setup("run");
  s.ctx.agents.set("run", { status: "running" });
  s.ctx.sessions.set("run", {});
  assert.equal(
    (await json(await s.call(JSON.stringify({ sessionId: "run" })))).body
      .reason,
    "session-running",
  );
  s = setup("act");
  s.ctx.waterfall = async () => [{ kind: "terminal" }];
  assert.deepEqual(
    (await json(await s.call(JSON.stringify({ sessionId: "act" })))).body,
    { ok: false, reason: "session-active", kinds: ["terminal"] },
  );
});

test("concurrent deletes of one id report busy", async () => {
  const s = setup("con");
  const [a, b] = await Promise.all([
    s.call(JSON.stringify({ sessionId: "con" })),
    s.call(JSON.stringify({ sessionId: "con" })),
  ]);
  assert.deepEqual(
    [(await a.json()).ok, (await b.json()).reason],
    [true, "busy"],
  );
});

test("registry cleanup does not detach a session reopened after lease release", async (t) => {
  const s = setup("reopened");
  let cleanup = 0;
  s.ctx.sessionPersistence.open = async (id, access) => ({
    id, access, close: async () => {
      s.ctx.sessions.set("reopened", {});
    },
  });
  s.ctx.get = (key) =>
    key === "workspaceRegistry"
      ? {
          unpinSession() {
            cleanup++;
          },
          unarchiveSession() {
            cleanup++;
          },
          list() {
            cleanup++;
            return [];
          },
        }
      : undefined;
  const { body } = await json(await s.call('{"sessionId":"reopened"}'));
  assert.equal(body.ok, true);
  assert.equal(cleanup, 0);
});

test("registry enumeration does not detach a session reopened while enumeration is pending", async (t) => {
  const s = setup("reg-race");
  let detached = 0;
  s.ctx.get = (key) =>
    key === "workspaceRegistry"
      ? {
          unpinSession() {},
          unarchiveSession() {},
          async list() {
            s.ctx.sessions.set("reg-race", {});
            return [
              {
                sessionIds: ["reg-race"],
                detachSession() {
                  detached++;
                },
              },
            ];
          },
        }
      : undefined;
  const { body } = await json(await s.call('{"sessionId":"reg-race"}'));
  assert.equal(body.ok, true);
  assert.equal(detached, 0);
});

test("a missing writer lease never authorizes deletion", async (t) => {
  const s = setup("lease");
  s.ctx.sessionPersistence.open = async () => null;
  assert.equal(
    (await json(await s.call('{"sessionId":"lease"}'))).body.reason,
    "writer-held",
  );
  assert.deepEqual(readdirSync(s.dir), ["session.jsonl"]);
  assert.deepEqual(s.emitted, []);
});

test("a changed working directory invalidates the lease snapshot", async (t) => {
  const s = setup("cwd");
  let released = 0;
  s.ctx.sessionPersistence.open = async (id, access) => {
    s.store.get("cwd").header.cwd = "/other";
    return {
      id, access, close() {
        released++;
      },
    };
  };
  assert.equal(
    (await json(await s.call('{"sessionId":"cwd"}'))).body.reason,
    "unsupported-artifact",
  );
  assert.equal(released, 1);
  assert.deepEqual(readdirSync(s.dir), ["session.jsonl"]);
});

test("workspace cleanup bounds concurrency and isolates one rejected detach", async (t) => {
  const s = setup("pool");
  let active = 0,
    peak = 0,
    completed = 0;
  s.ctx.get = () => ({
    unpinSession() {},
    unarchiveSession() {},
    list: () =>
      Array.from({ length: 19 }, (_, i) => ({
        sessionIds: ["pool"],
        async detachSession() {
          peak = Math.max(peak, ++active);
          await new Promise((resolve) => setImmediate(resolve));
          active--;
          completed++;
          if (i === 2) throw Error("offline");
        },
      })),
  });
  assert.equal(
    (await json(await s.call('{"sessionId":"pool"}'))).body.ok,
    true,
  );
  assert.deepEqual([peak, completed, active], [4, 19, 0]);
});

test("rejects malformed UTF-8 and cancels streams exceeding the limit", async () => {
  const { readBoundedBody } = await import("../../lib/server/http.js");
  await assert.rejects(
    readBoundedBody(new Response(Uint8Array.of(255))),
    TypeError,
  );
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      controller.enqueue(Uint8Array.of(1, 2));
    },
    cancel() {
      cancelled = true;
    },
  });
  assert.equal(await readBoundedBody({ body }, 3), null);
  assert.equal(cancelled, true);
  assert.equal(body.locked, false);
});

test("a replacement session with the same id survives lease acquisition", async () => {
  const s = setup("reuse");
  let released = false;
  s.ctx.sessionPersistence.open = async (id, access) => {
    s.store.get("reuse").header.createdAt = 42;
    return { id, access, close() { released = true; } };
  };
  assert.equal((await json(await s.call('{"sessionId":"reuse"}'))).body.reason, "session-changed");
  assert.equal(released, true);
  assert.deepEqual(readdirSync(s.dir), ["session.jsonl"]);
  assert.deepEqual(s.emitted, []);
});

test("a log modified during the last activity check is preserved", async () => {
  const s = setup("changed");
  let checks = 0;
  s.ctx.waterfall = async () => {
    if (++checks === 3) writeFileSync(join(s.dir, "session.jsonl"), "new content");
    return [];
  };
  assert.equal((await json(await s.call('{"sessionId":"changed"}'))).body.reason, "session-changed");
  assert.equal(readFileSync(join(s.dir, "session.jsonl"), "utf8"), "new content");
  assert.deepEqual(s.emitted, []);
});


for (const scenario of ["owned", "unknown", "duplicate", "replaced", "running", "throws", "declined", "explicit", "still-open"]) {
  test("temporary idle writer compatibility / " + scenario, async () => {
    const id="temp-idle", session={id}, effect=Symbol.for("cordis.effect");
    const meta={}, agent={id,session,status:"idle",phase:{kind:"idle"},
      scope:{rawDispose:{[effect]:meta}},
      loopCtx:{fiber:{_disposables:[{[effect]:{label:"agentLoop.scope("+id+")",children:[meta]}}]}}};
    let calls=0;
    const close=()=>{
      calls++;
      if (scenario==="throws") throw Error("simulated close failure");
      if (scenario==="still-open") return;
      ctx.agents.delete(id);
      ctx.sessions.delete(id);
      if (scenario==="replaced") ctx.sessions.set(id,{id});
    };
    close[effect]={label:"agentLoop.lifecycle("+id+")"};
    const resolveIdleClose = scenario==="explicit" ? ()=>close : scenario==="declined" ? ()=>null : undefined;
    const {ctx,dir,call}=setup(id,undefined,{resolveIdleClose});
    ctx.sessions.set(id,session);
    ctx.agents.set(id,agent);
    if (scenario==="running") agent.status="running";
    if (scenario==="unknown" || scenario==="explicit") delete agent.loopCtx;
    ctx.get=key=>key==="sessionController" ? {ctx:{fiber:{
      _disposables:scenario==="duplicate"?[close,close]:[close]}}}:undefined;
    const result=await (await call(JSON.stringify({sessionId:id}))).json();
    const success=["owned","explicit"].includes(scenario);
    assert.equal(result.ok,success,JSON.stringify(result));
    assert.equal(calls,["unknown","duplicate","declined","running"].includes(scenario)?0:1);
    if (!success) {
      assert.equal(readFileSync(join(dir,"session.jsonl"),"utf8"),"x");
      assert.equal(result.reason,scenario==="running"?"session-running":"session-open");
    }
  });
}


// ---- close-before-failure, cascade, cleanup, deadline ----------------------

function attachIdle(s, id) {
  const session = { id };
  const agent = { id, session, status: "idle", phase: { kind: "idle" } };
  let closes = 0;
  s.ctx.sessions.set(id, session);
  s.ctx.agents.set(id, agent);
  const close = async () => {
    closes += 1;
    s.ctx.agents.delete(id);
    s.ctx.sessions.delete(id);
  };
  return { closes: () => closes, options: { resolveIdleClose: () => close } };
}

function setupIdle(id, files, extra = {}) {
  // resolveIdleClose is bound after setup, so install through a mutable holder.
  const holder = { resolve: () => null };
  const s = setup(id, files, { ...extra, resolveIdleClose: (...a) => holder.resolve(...a) });
  const idle = attachIdle(s, id);
  holder.resolve = idle.options.resolveIdleClose;
  return { s, idle };
}

test("an idle session is not closed when the layout check fails first", async (t) => {
  const { s, idle } = setupIdle("keep-open");
  createLinkedGeneration(s, t);
  const { body } = await json(await s.call('{"sessionId":"keep-open"}'));
  assert.equal(body.reason, "unsupported-artifact");
  assert.equal(body.detail, "links");
  assert.equal(body.closed, undefined);
  assert.equal(idle.closes(), 0, "the live session must stay open");
  assert.ok(s.ctx.sessions.has("keep-open"));
});

test("reports closed:true when a failure happens after the idle session was closed", async (t) => {
  const { s, idle } = setupIdle("held");
  s.ctx.sessionPersistence.open = async (id, access) => {
    const error = new Error("held");
    error.name = "SessionAlreadyOwnedError";
    throw error;
  };
  const { body } = await json(await s.call('{"sessionId":"held"}'));
  assert.equal(body.reason, "writer-held");
  assert.equal(body.closed, true);
  assert.equal(idle.closes(), 1);
  assert.equal(readFileSync(join(s.dir, "session.jsonl"), "utf8"), "x");
  assert.deepEqual(s.emitted, []);
});

test("removes the leftover lock file and the empty session directory", async () => {
  const s = setup("tidy", ["session.jsonl", "session.lock"]);
  const { body } = await json(await s.call('{"sessionId":"tidy"}'));
  assert.deepEqual(body, { ok: true, alreadyGone: false });
  assert.equal(existsSync(s.dir), false);
  assert.ok(existsSync(join(s.root, "proj")), "the shared project directory stays");
});

test("keeps the lock file when pruning is disabled, and never removes unknown files", async () => {
  const kept = setup("lock-kept", ["session.jsonl", "session.lock"], { pruneLockFile: false });
  assert.equal((await json(await kept.call('{"sessionId":"lock-kept"}'))).body.leftover, 1);
  assert.deepEqual(readdirSync(kept.dir), ["session.lock"]);
  const unknown = setup("unknown", ["session.jsonl", "session.lock", "notes.txt", "extra.bin"]);
  const { body } = await json(await unknown.call('{"sessionId":"unknown"}'));
  assert.equal(body.leftover, 2);
  assert.deepEqual(readdirSync(unknown.dir).sort(), ["extra.bin", "notes.txt", "session.lock"]);
});

function addChild(s, childId, parentId, extra = {}) {
  const dir = join(s.root, "proj", enc(childId));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "session.jsonl"), "child");
  s.store.set(childId, {
    header: { id: childId, cwd: "/w", origin: "subagent", parentSessionId: parentId, ...extra },
    location: { kind: "jsonl", path: join(dir, "session.jsonl") },
  });
  return dir;
}

test("deleting a parent also deletes its sub-agent sessions", async () => {
  const s = setup("parent");
  const removed = [];
  s.ctx.sessionPersistence.open = async (id, access) => ({
    id, access, close: async () => removed.push(id),
  });
  const a = addChild(s, "child-a", "parent");
  const b = addChild(s, "child-b", "parent");
  const grand = addChild(s, "grand", "child-a");
  const other = addChild(s, "unrelated", "someone-else");
  const { body } = await json(await s.call('{"sessionId":"parent"}'));
  assert.deepEqual(body, { ok: true, alreadyGone: false, children: 3, removedChildIds: ["grand", "child-b", "child-a"] });
  for (const dir of [s.dir, a, b, grand]) assert.equal(existsSync(dir), false, dir);
  assert.ok(existsSync(other), "another session's sub-agent is untouched");
  assert.deepEqual(s.emitted, []);
  assert.deepEqual(new Set(removed), new Set(["parent", "child-a", "child-b", "grand"]));
  assert.equal(removed.at(-1), "parent", "the parent is removed last");
});

test("a sub-agent that cannot be deleted leaves the parent and its siblings untouched", async () => {
  const s = setup("parent2");
  const a = addChild(s, "kid-a", "parent2");
  const b = addChild(s, "kid-b", "parent2");
  s.ctx.agents.set("kid-b", { id: "kid-b", status: "running" });
  const { body } = await json(await s.call('{"sessionId":"parent2"}'));
  assert.equal(body.reason, "session-running");
  assert.equal(body.child, "kid-b");
  for (const dir of [s.dir, a, b]) assert.ok(existsSync(join(dir, "session.jsonl")), dir);
  assert.deepEqual(s.emitted, []);
});

test("a sub-agent session still cannot be deleted on its own", async () => {
  const s = setup("p3");
  const dir = addChild(s, "solo", "p3");
  const { body } = await json(await s.call('{"sessionId":"solo"}'));
  assert.equal(body.reason, "unsupported-artifact");
  assert.ok(existsSync(join(dir, "session.jsonl")));
});

test("a host-provided child resolver replaces directory scanning", async () => {
  const s = setup("p4", ["session.jsonl"], { resolveChildren: async (_, id) => id === "p4" ? ["custom-kid"] : [] });
  const dir = addChild(s, "custom-kid", "nobody");
  const { body } = await json(await s.call('{"sessionId":"p4"}'));
  assert.equal(body.children, 1);
  assert.equal(existsSync(dir), false);
});

test("a generation that vanishes before unlink is skipped instead of failing", async () => {
  const s = setup("vanish", ["session.jsonl", "session.v2.jsonl"]);
  let checks = 0;
  s.ctx.waterfall = async () => {
    if (++checks === 3) unlinkSync(join(s.dir, "session.v2.jsonl"));
    return [];
  };
  const { body } = await json(await s.call('{"sessionId":"vanish"}'));
  assert.equal(body.ok, true);
  assert.equal(existsSync(s.dir), false);
});

test("the server stops before committing when its own deadline passes", async () => {
  const s = setup("slow", ["session.jsonl"], { deadlineMs: 20 });
  s.ctx.waterfall = async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
    return [];
  };
  const { body } = await json(await s.call('{"sessionId":"slow"}'));
  assert.equal(body.reason, "timeout");
  assert.equal(readFileSync(join(s.dir, "session.jsonl"), "utf8"), "x");
  assert.deepEqual(s.emitted, []);
});


test("a persistence abort raised after the server deadline is reported as timeout", async () => {
  const s = setup("slow-abort", ["session.jsonl"], { deadlineMs: 20 });
  const stat = s.ctx.sessionPersistence.stat;
  // Skip descendant lookup so the first stat happens after the deadline
  // inside deleteOne, whose caller is the route handler's generic catch.
  s.ctx.sessionPersistence.listChildren = async () => [];
  s.ctx.sessionPersistence.stat = async (id, options) => {
    await new Promise((resolve) => setTimeout(resolve, 80));
    options?.signal?.throwIfAborted();
    return stat(id);
  };
  const { body } = await json(await s.call('{"sessionId":"slow-abort"}'));
  assert.equal(body.reason, "timeout");
  assert.equal(readFileSync(join(s.dir, "session.jsonl"), "utf8"), "x");
});

test("busy-file retries wait several seconds, not a quarter of one", () => {
  assert.ok(UNLINK_RETRY_MS.reduce((a, b) => a + b, 0) >= 3000);
});

test("SQLite never reaches the legacy resolver, writer lease or close", async () => {
  const s = setup("sqlite");
  const row = s.store.get("sqlite");
  row.location.kind = "sqlite";
  row.sizeBytes = 100;
  let calls = 0;
  s.ctx.sessions.set("sqlite", { close: () => calls++ });
  s.ctx.sessionPersistence.findLog = s.ctx.sessionPersistence.open = () => calls++;
  const { body } = await json(await s.call('{"sessionId":"sqlite"}'));
  assert.equal(body.reason, "unsupported-artifact");
  assert.equal(calls, 0);
  assert.deepEqual(s.emitted, []);
  assert.ok(existsSync(row.location.path));
});

test("child lookup failure stops before lease, close or removal", async () => {
  for (const failAt of ["root","kid"]) {
    const s = setup("root");
    const kid = addChild(s,"kid","root");
    let mutations = 0;
    s.ctx.sessionPersistence.listChildren = async id => {
      if (id === failAt) throw Error("offline");
      return ["kid"];
    };
    s.ctx.sessionPersistence.open = () => mutations++;
    s.ctx.sessions.set("root", {close: () => mutations++});
    const {body} = await json(await s.call('{"sessionId":"root"}'));
    assert.equal(body.reason,"child-lookup-failed");
    assert.equal(mutations,0);
    assert.ok(existsSync(kid) && existsSync(s.dir));
  }
});

test("project scan follows raw parentSession beyond four generations", async () => {
  const s = setup("0");
  for (let i=1; i<=7; i++) addChild(s,String(i),undefined,{parentSession:String(i-1)});
  const {body} = await json(await s.call('{"sessionId":"0"}'));
  assert.equal(body.children,7);
  assert.equal(existsSync(s.dir),false);
});

test("an unreadable neighbour blocks a partial descendant scan", async () => {
  const s = setup("root");
  addChild(s,"kid","root");
  const stat = s.ctx.sessionPersistence.stat;
  s.ctx.sessionPersistence.stat = id => id === "kid" ? Promise.reject(Error("offline")) : stat(id);
  const {body} = await json(await s.call('{"sessionId":"root"}'));
  assert.equal(body.reason,"child-lookup-failed");
  assert.ok(existsSync(s.dir));
});

test("public JSONL capabilities never read private backend fields", async () => {
  const s = setup("public");
  const db = s.ctx.sessionPersistence;
  const reads = [];
  for (const name of ["root","acquireLease","findLog"])
    Object.defineProperty(db,name,{get(){reads.push(name); throw Error("private");}});
  const probe = async () => (await json(await s.call('{"operation":"capabilities"}'))).body;
  assert.deepEqual(await probe(), {permanentDelete:true});
  assert.ok(existsSync(s.dir));
  const root = db.config.root;
  db.config.root = "relative";
  assert.deepEqual(await probe(), {permanentDelete:false});
  db.config.root = root;
  assert.equal((await json(await s.call('{"sessionId":"public"}'))).body.ok,true);
  assert.deepEqual(reads,[]);
});

test("a future host provider owns refusals and never falls through to JSONL", async () => {
  let calls = 0;
  const s = setup("provider", ["session.jsonl"], {deletionProvider:{
    available: () => true,
    async remove(ctx, id, signal) {
      assert.equal(id,"provider");
      assert.equal(signal.aborted,false);
      calls++;
      return {ok:false,reason:"denied"};
    },
  }});
  assert.deepEqual((await json(await s.call('{"sessionId":"provider"}'))).body,{ok:false,reason:"denied"});
  assert.equal(calls,1);
  assert.ok(existsSync(join(s.dir,"session.jsonl")));
});

test("read handles and changed revisions cannot authorize deletion", async () => {
  for (const mode of ["read","write"]) {
    const s = setup("revision");
    let closed = 0;
    const snapshot = s.store.get("revision");
    snapshot.revision = "old";
    s.ctx.sessionPersistence.open = async (id,access) => {
      assert.equal(access,"write");
      snapshot.revision = "new";
      return {id,access:mode,close(){closed++}};
    };
    const {body} = await json(await s.call('{"sessionId":"revision"}'));
    assert.equal(body.reason, mode === "read" ? "writer-held" : "session-changed");
    assert.equal(closed,1);
    assert.ok(existsSync(snapshot.location.path));
  }
});
test("host listing deletes side and nested subagent records despite unrelated corrupt logs", async () => {
  const s = setup("audit-root");
  const side = addChild(s, "audit-side", undefined, { origin: "side", parentSession: "audit-root" });
  const nested = addChild(s, "audit-nested", undefined, { parentSession: "audit-side" });
  const unrelated = addChild(s, "audit-corrupt", "unrelated");
  const stat = s.ctx.sessionPersistence.stat;
  s.ctx.sessionPersistence.stat = async (id) => {
    if (id === "audit-corrupt") throw Error("broken header");
    return stat(id);
  };
  let lists = 0;
  s.ctx.sessionPersistence.list = async () => {
    lists++;
    return [...s.store.values()].filter(({ header }) => header.id !== "audit-corrupt");
  };
  const { body } = await json(await s.call('{"sessionId":"audit-root"}'));
  assert.equal(body.ok, true);
  assert.equal(lists, 1);
  assert.deepEqual(new Set(body.removedChildIds), new Set(["audit-side", "audit-nested"]));
  for (const dir of [s.dir, side, nested]) assert.equal(existsSync(dir), false);
  assert.ok(existsSync(unrelated));
});

test("side sessions are only deleted through a verified parent", async () => {
  const s = setup("audit-parent");
  const side = addChild(s, "audit-side", "audit-parent", { origin: "side" });
  s.ctx.sessionPersistence.list = async () => [...s.store.values()];
  const direct = await json(await s.call('{"sessionId":"audit-side"}'));
  assert.equal(direct.body.reason, "unsupported-artifact");
  assert.ok(existsSync(side));
  const snap = s.store.get("audit-side");
  const stat = s.ctx.sessionPersistence.stat;
  s.ctx.sessionPersistence.stat = async (id) =>
    id === "audit-side" ? { ...snap, header: { ...snap.header, parentSession: "other" } } : stat(id);
  const changed = await json(await s.call('{"sessionId":"audit-parent"}'));
  assert.equal(changed.body.reason, "child-lookup-failed");
  assert.ok(existsSync(side) && existsSync(s.dir));
});

test("a descendant that vanishes before lock does not block parent deletion or misreport closed", async () => {
  const s = setup("parent-vanish");
  const kidDir = addChild(s, "kid-vanish", "parent-vanish");
  s.ctx.sessionPersistence.list = async () => [...s.store.values()];
  const stat = s.ctx.sessionPersistence.stat;
  let kidStats = 0;
  s.ctx.sessionPersistence.stat = async (id) => {
    if (id === "kid-vanish" && ++kidStats >= 2) {
      s.store.delete(id);
      rmSync(kidDir, { recursive: true, force: true });
      return null;
    }
    return stat(id);
  };
  const { body } = await json(await s.call('{"sessionId":"parent-vanish"}'));
  assert.equal(body.ok, true);
  assert.equal(existsSync(s.dir), false);
});

test("closing a descendant before failure does not report the parent session as closed", async () => {
  const holder = { resolve: () => null };
  const s = setup("parent-stay", ["session.jsonl"], {
    resolveIdleClose: (...args) => holder.resolve(...args),
  });
  addChild(s, "kid-idle", "parent-stay");
  s.ctx.sessionPersistence.list = async () => [...s.store.values()];
  const idleKid = attachIdle(s, "kid-idle");
  holder.resolve = idleKid.options.resolveIdleClose;
  s.ctx.sessionPersistence.open = async (id, access) => {
    if (id === "parent-stay") {
      const error = new Error("held");
      error.name = "SessionAlreadyOwnedError";
      throw error;
    }
    return { id, access, close: async () => {} };
  };
  const { body } = await json(await s.call('{"sessionId":"parent-stay"}'));
  assert.equal(body.ok, false);
  assert.equal(body.reason, "writer-held");
  assert.equal(body.closed, undefined, "only closing the root session sets closed:true");
});
