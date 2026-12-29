// The deferred chunk is the only way the usage ledger and the sidebar's
// low-frequency panels reach the page, so every way of reaching it has to be
// tried before the suite gives up and keeps those features off.

import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

async function loadLazy() {
  const mod = await import(
    pathToFileURL(path.resolve(import.meta.dirname, "../../src/engine/lazy.js")).href
  );
  return mod.default;
}

async function harness(chunk, entrySrc = "", href = "http://host.invalid/app/") {
  const appended = [];
  const warned = [];
  const env = {
    document: {
      createElement: () => ({}),
      head: {
        appendChild(node) {
          appended.push(node);
          return node;
        },
      },
      currentScript: { src: entrySrc },
    },
    HTMLScriptElement: class {},
    location: { href },
    console: { warn: (...args) => warned.push(args.join(" ")) },
    setTimeout: () => ({ unref() {} }),
    clearTimeout() {},
  };
  return { env, appended, warned, init: (await loadLazy())(env, chunk, entrySrc) };
}

const CHUNK = {
  route: "/claude-suite-chunk/client-lazy.abc123def456.js",
  stableRoute: "/claude-suite-chunk/client-lazy.js",
  file: "client.lazy.js",
};

test("the loader falls through to the next route when one fails", async () => {
  const { env, appended, init } = await harness(CHUNK);
  const pending = init.ensure();
  assert.equal(appended.length, 1);
  assert.equal(appended[0].src, CHUNK.route);
  appended[0].onerror();
  assert.equal(appended.length, 2, "a failed route must not end the attempt");
  assert.equal(appended[1].src, CHUNK.stableRoute);
  env.__CLAUDE_SUITE_LAZY__ = { initUsage: () => {} };
  appended[1].onload();
  const payload = await pending;
  assert.equal(payload, env.__CLAUDE_SUITE_LAZY__);
  assert.equal(init.status().status, "ready");
});

test("the chunk is also looked for next to the entry script", async () => {
  const { appended, init } = await harness(
    CHUNK,
    "http://host.invalid/plugins/dsh-claude-suite/lib/client.js",
  );
  init.ensure();
  appended[0].onerror();
  appended[1].onerror();
  assert.equal(
    appended[2].src,
    "http://host.invalid/plugins/dsh-claude-suite/lib/client.lazy.js",
  );
});

test("a chunk that never arrives leaves the feature off and says so once", async () => {
  const { appended, warned, init } = await harness(CHUNK);
  const pending = init.ensure();
  while (appended.length) appended.shift().onerror();
  assert.equal(await pending, null);
  assert.equal(init.status().status, "unavailable");
  assert.equal(init.status().reason, "network");
  assert.equal(warned.length, 1);
  assert.match(warned[0], /deferred chunk unavailable/);
});

test("a payload the host already has is used without a request", async () => {
  const { env, appended, init } = await harness(CHUNK);
  env.__CLAUDE_SUITE_LAZY__ = { initUsage: () => {} };
  assert.equal(await init.ensure(), env.__CLAUDE_SUITE_LAZY__);
  assert.equal(appended.length, 0);
});

test("an environment that cannot host a script never starts one", async () => {
  const { env, appended, init } = await harness(CHUNK);
  delete env.HTMLScriptElement;
  assert.equal(await init.ensure(), null);
  assert.equal(init.status().reason, "no-script-host");
  assert.equal(appended.length, 0);
});

test("one eight-second deadline covers fallbacks and ignores late network callbacks", async () => {
  const {env, init, appended, warned} = await harness(CHUNK);
  const timers = new Map();
  env.setTimeout = (fn, ms) => { timers.set(1, {fn,ms}); return 1; };
  env.clearTimeout = id => timers.delete(id);
  const pending = init.ensure();
  assert.equal(timers.get(1).ms,8000);
  const stale = appended[0].onerror;
  stale();
  stale();
  assert.equal(appended.length,2);
  assert.equal(timers.size,1);
  const late = appended[1].onload;
  timers.get(1).fn();
  late();
  assert.equal(await pending,null);
  assert.equal(init.status().reason,"timeout");
  assert.equal(timers.size,0);
  assert.equal(warned.length,1);
  assert.equal(appended[1].onload,null);
});

test("rejected script assignment falls back without rejecting callers",async()=>{
  const {env,init,appended}=await harness(CHUNK);
  let i=0;
  env.document.createElement=()=>++i===1?{set src(value){throw Error("blocked")}}:{};
  const pending=init.ensure();
  assert.equal(appended[0]?.src,CHUNK.stableRoute);
  env.__CLAUDE_SUITE_LAZY__={};
  appended[0].onload();
  assert.equal(await pending,env.__CLAUDE_SUITE_LAZY__);
});

test("client teardown settles pending imports and ignores late script callbacks", async () => {
  const { init, appended, warned } = await harness(CHUNK);
  const pending = init.ensure();
  const late = appended[0].onerror;
  init.dispose();
  init.dispose();
  late();
  assert.equal(await pending, null);
  assert.equal(appended.length, 1);
  assert.equal(appended[0].onload, null);
  assert.deepEqual(warned, []);
});

test("a stale desktop cache cannot mix deferred modules across builds", async () => {
  const { init, env, appended } = await harness({...CHUNK, build: "new"});
  env.__CLAUDE_SUITE_LAZY__ = {build:"old"};
  const pending = init.ensure();
  appended[0].onload();
  env.__CLAUDE_SUITE_LAZY__ = {build:"new"};
  appended[1].onload();
  assert.equal((await pending).build,"new");
});
test("startup waits for paint, shares one request and cancels on teardown", async () => {
  for (const cancel of [false, true]) {
    const {init,env,appended}=await harness(CHUNK);
    const frames=[];
    env.requestAnimationFrame=fn=>frames.push(fn);
    const pending=init.afterPaint();
    assert.equal(init.afterPaint(),pending);
    init.schedule();
    frames.shift()();
    assert.equal(appended.length,0);
    if(cancel) init.dispose();
    frames.shift()();
    assert.equal(appended.length,cancel?0:1);
    if(!cancel){
      env.__CLAUDE_SUITE_LAZY__={ok:true};
      appended[0].onload();
    }
    assert.equal(await pending,cancel?null:env.__CLAUDE_SUITE_LAZY__);
    init.dispose();
  }
});

test("startup timeout loads once when a background window receives no frames",async()=>{
  const {init,env,appended}=await harness(CHUNK);
  let timeout,frame;
  env.requestAnimationFrame=fn=>{frame=fn;return 1};
  env.setTimeout=(fn,ms)=>{if(ms===150) timeout=fn;return 2};
  const pending=init.afterPaint();
  timeout();
  frame();
  assert.equal(appended.length,1);
  env.__CLAUDE_SUITE_LAZY__={ok:true};
  appended[0].onload();
  assert.equal(await pending,env.__CLAUDE_SUITE_LAZY__);
  init.dispose();
});

test("desktop reload prefers the current package revision over stale server bytes", async () => {
  const entry = "dsh-app://app/plugins/??dsh-claude-suite/client.js&rev=abc123";
  const {env, appended, init} = await harness({...CHUNK, build:"current"}, entry, "dsh-app://app/");
  env.__CLAUDE_SUITE_LAZY__ = {build:"old"};
  const pending = init.ensure();
  assert.equal(appended[0].src, "/plugins/dsh-claude-suite/client.lazy.js?rev=abc123");
  env.__CLAUDE_SUITE_LAZY__ = {build:"current"};
  appended[0].onload();
  assert.equal((await pending).build,"current");
  assert.equal(appended.length,1);
});

test("desktop chunk failures fall back without accepting another package or revision", async () => {
  const entry = "dsh-app://app/plugins/??dsh-claude-suite/client.js&rev=abc123";
  for (const url of [entry, entry.replace("app/", "other/"), entry.replace("claude-suite","other"), entry+"&bad=1"]) {
    const {env, appended, init} = await harness({...CHUNK, build:"new"},url,"dsh-app://app/");
    const pending = init.ensure();
    if (url===entry) appended[0].onerror();
    assert.equal(appended.at(-1).src,CHUNK.route);
    env.__CLAUDE_SUITE_LAZY__ = {build:"old"};
    appended.at(-1).onload();
    assert.equal(appended.at(-1).src,CHUNK.stableRoute);
    appended.at(-1).onload();
    assert.equal(await pending,null);
    assert.equal(init.status().reason,"build-mismatch");
  }
});

test("desktop multi-plugin combo URL still resolves the pinned deferred chunk revision", async () => {
  const entry = "dsh-app://app/plugins/??other-plugin/client.js,dsh-claude-suite/client.js,another/client.js&rev=xyz789";
  const { env, appended, init } = await harness({ ...CHUNK, build: "current" }, entry, "dsh-app://app/");
  const pending = init.ensure();
  assert.equal(appended[0].src, "/plugins/dsh-claude-suite/client.lazy.js?rev=xyz789");
  env.__CLAUDE_SUITE_LAZY__ = { build: "current" };
  appended[0].onload();
  assert.equal((await pending).build, "current");
});

test("DSH web combo does not probe the desktop sibling before the pinned web route", async () => {
  const {env,appended,init}=await harness(CHUNK,"http://host.invalid/plugins/??dsh-claude-suite/client.js&rev=web1");
  const ready=init.ensure();
  assert.equal(appended[0].src,CHUNK.route);
  env.__CLAUDE_SUITE_LAZY__={loaded:true};
  appended[0].onload();
  assert.equal((await ready).loaded,true);
  assert.equal(appended.length,1);
});
