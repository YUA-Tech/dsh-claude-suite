import { createRequire } from "node:module";
const {version} = createRequire(import.meta.url)("../../package.json");
import initDomBus from "../../src/engine/domBus.js";
import test from "node:test";
import assert from "node:assert/strict";
import geometry from "../../src/engine/geometry.js";
import guard from "../../src/engine/guard.js";
import style from "../../src/engine/style.js";
import resources from "../../src/engine/resources.js";
import initCse from "../../src/engine/cse.js";
import initFontRuntime from "../../src/engine/fontRuntime.js";

/**
 * The scheduler's own contract, driven with a frame it cannot get for free.
 *
 * Everything else in the suite reaches the scheduler through a feature, which
 * means a feature that cancels on its own would hide a scheduler that does not.
 * These four tests hold the scheduler itself to the rules the features rely on:
 * a cancelled task never runs, a frame is only held while work is queued, work
 * queued from inside a frame is still served, and stopping releases the frame.
 */

const api = initCse(
  geometry(),
  guard(),
  {
    createMotionCore: () => ({
      start() {},
      stop() {},
      modeChanged() {},
      sampleFrame() {},
      snapshot() {},
    }),
  },
  resources(),
  style(),
  version,
);

function harness(now = () => 0) {
  let frame = null;
  const env = {
    performance: { now },
    console,
    document: { body: {}, visibilityState: "visible" },
    requestAnimationFrame(fn) {
      frame = fn;
      return 1;
    },
    cancelAnimationFrame() {
      frame = null;
    },
  };
  const cse = api.createCse(env);
  cse.start({}, "quality");
  return {
    cse,
    get pending() {
      return frame;
    },
    run(t = 0) {
      const fn = frame;
      frame = null;
      fn(t);
    },
  };
}

test("a cancelled task never runs, and the frame is released when nothing is left", () => {
  const h = harness();
  const seen = [];
  const first = h.cse.schedule(() => seen.push("first"));
  h.cse.schedule(() => seen.push("second"));
  assert.ok(h.pending, "scheduling work asks for a frame");

  h.cse.cancel(first);
  h.run(16);
  assert.deepEqual(seen, ["second"], "the cancelled task must not run");
  assert.equal(
    h.pending,
    null,
    "a frame must not be held once no work is queued",
  );
});

test("work queued from inside a frame is still served", () => {
  const h = harness();
  const seen = [];
  h.cse.schedule(() => {
    seen.push("first");
    h.cse.schedule(() => seen.push("second"));
  });
  h.run(16);
  assert.deepEqual(seen, ["first"]);
  assert.ok(
    h.pending,
    "the task queued from inside the frame needs a frame of its own",
  );
  h.run(32);
  assert.deepEqual(seen, ["first", "second"]);
  assert.equal(h.pending, null);
});

test("cancelling a task that does not exist changes nothing", () => {
  const h = harness();
  const seen = [];
  h.cse.schedule(() => seen.push("ran"));
  h.cse.cancel(987654);
  h.run(16);
  assert.deepEqual(seen, ["ran"]);
});

test("stopping releases the frame and refuses new work", () => {
  const h = harness();
  const seen = [];
  h.cse.schedule(() => seen.push("ran"));
  h.cse.stop();
  assert.equal(h.pending, null, "stopping must release the frame it holds");
  assert.equal(
    h.cse.schedule(() => seen.push("late")),
    0,
    "a stopped scheduler accepts no work",
  );
  assert.deepEqual(seen, []);
});

test("fontRuntime skips listener registration when CSS has zero font routes", () => {
  const fontRuntime = initFontRuntime({}, {});
  const styleEl = { textContent: "" };
  let fontEventsCalled = 0;
  const cleanup = fontRuntime.installSuiteStyle(styleEl, ".a{color:red}", {
    __DSH_TRANSPORT__: {
      fetch() {
        throw new Error("should not fetch when zero font routes exist");
      },
    },
    document: {
      baseURI: "https://example.local/",
      fonts: {
        addEventListener() {
          fontEventsCalled++;
          throw new Error("should not attach font loadingerror listener");
        },
      },
    },
  });
  assert.equal(fontEventsCalled, 0);
  assert.equal(styleEl.textContent, ".a{color:red}");
  cleanup();
});

test("dispatch preserves masks and input order in all scheduler modes", () => {
  const { cse } = harness();
  assert.equal(cse.snapshot().version, version);
  const records = [
    "childList",
    "attributes",
    "characterData",
    "attributes",
  ].map((type) => ({ type }));
  for (const mode of ["off", "auto", "quality", "performance"]) {
    cse.setMode(mode);
    const delivered = [];
    const subscriptions = new Set(
      [1, 6, 7].map((mask) => ({
        mask,
        filter: () => true,
        callback: (list) => delivered.push(list),
      })),
    );
    cse.dispatch(records, subscriptions, () => true);
    assert.deepEqual(delivered, [
      records.slice(0, 1),
      records.slice(1),
      records,
    ]);
  }
  cse.stop();
});

test("a listener removed during a filter receives no stale delivery", () => {
  const { cse } = harness();
  const listeners = new Set();
  listeners.add({
    type: "attributes",
    filter() {
      listeners.clear();
      return true;
    },
    callback: assert.fail,
  });
  cse.dispatch([{ type: "attributes" }], listeners, () => true);
  assert.equal(cse.snapshot().domErrors, 0);
  cse.stop();
});

test("a failed installation cannot leak resources created during rollback", () => {
  const core = resources().createResourceCore();
  let released = 0;
  assert.throws(
    () =>
      core.transaction(() => {
        core.scope().own(() => core.scope().own(() => released++));
        throw Error("install");
      }),
    /install/,
  );
  assert.equal(released, 1);
  assert.deepEqual(core.snapshot(), { scopes: 0, resources: 0 });
});

test("clone policy permits local references and declines ambiguous paint attributes", () => {
  const check = (value) =>
    api.safeCloneNode(
      { nodeType: 1, localName: "path", attributes: [{ name: "fill", value }] },
      { attributes: 0, limit: 1024 },
    );
  assert.equal(check("url(#accent)"), true);
  assert.equal(check("url(https://example.invalid/a)"), false);
  assert.equal(check("var(--accent)/*x*/"), false);
  assert.equal(check("a" + String.fromCharCode(92) + "b"), false);
});

test("text query caches are shared within a batch and reset before the next one", () => {
  const { cse } = harness();
  let deliver,
    lookups = 0,
    ghost = false;
  const env = {
    document: { body: {} },
    MutationObserver: class {
      constructor(fn) {
        deliver = fn;
      }
      observe() {}
      disconnect() {}
    },
  };
  const bus = initDomBus(api, {
    CHAT_FLOW_SELECTOR: "chat",
    GHOST_SELECTOR: "ghost",
  }).createDomBus(env, cse);
  const parent = {
    closest(selector) {
      lookups++;
      return ghost && selector === "ghost" ? this : null;
    },
  };
  const records = () =>
    Array.from({ length: 50 }, () => ({
      type: "characterData",
      target: { nodeType: 3, parentElement: parent },
    }));
  let count = 0;
  const dispose = bus.subscribe(
    (record) => !bus.recordClosest(record, "card"),
    (list) => {
      count += list.length;
    },
    "characterData",
  );
  deliver(records());
  assert.deepEqual([count, lookups], [50, 3]);
  ghost = true;
  deliver(records());
  assert.deepEqual([count, lookups], [50, 5]);
  dispose();
  cse.stop();
});

test("failure to enable text observation rolls back the new subscription", () => {
  const { cse } = harness();
  const env = {
    document: { body: {} },
    MutationObserver: class {
      observe(body, options) {
        if (options.characterData) throw Error("unavailable");
      }
      disconnect() {}
    },
  };
  const bus = initDomBus(api, {}).createDomBus(env, cse);
  const dispose = bus.subscribe(Boolean, () => {}, "attributes");
  assert.throws(
    () => bus.subscribe(Boolean, () => {}, "characterData"),
    /unavailable/,
  );
  assert.equal(bus.size, 1);
  assert.equal(bus.snapshot().observingCharData, false);
  dispose();
  assert.equal(bus.size, 0);
  cse.stop();
});

test("rollback cannot attach a listener through a surviving outer scope",()=>{
  const errors=[], core=resources().createResourceCore(e=>errors.push(e));
  const outer=core.scope();
  let listeners=0;
  const target={addEventListener(){listeners++},removeEventListener(){listeners--}};
  assert.throws(()=>core.transaction(()=>{
    outer.own(()=>outer.listen(target,"input",()=>{}, {signal:new AbortController().signal}));
    throw Error("rollback");
  }),/rollback/);
  assert.equal(listeners,0);
  assert.deepEqual(errors,[]);
  outer.dispose();
});

test("phase queues preserve barriers, cancellation, geometry and next-frame isolation", () => {
  const h = harness(), c = h.cse, seen = [];
  let reads = 0;
  const el = {getBoundingClientRect: () => ({width: ++reads})};
  c.schedule(() => seen.push("mixed"));
  const cancelled = c.schedulePipeline(() => seen.push("measure"), () => {
    c.cancel(cancelled);
    seen.push("cancel");
  }, () => seen.push("unexpected"));
  c.schedulePipeline(() => c.geometry.rect(el).width, width => {
    seen.push("compute");
    return width;
  }, width => {
    seen.push(width, c.geometry.rect(el).width);
    c.schedule(() => seen.push("next"), "read");
  });
  c.schedule(() => seen.push(c.geometry.rect(el).width), "read");
  h.run();
  h.run(16);
  assert.deepEqual(seen,[1,"measure","cancel","compute",1,2,"mixed","next"]);
  assert.equal(c.snapshot().pendingTasks,0);
  assert.equal(c.snapshot().taskErrors,0);
  assert.equal(h.pending,null);
});

test("overloaded frames drain overdue FIFO work without a fourth-frame burst", () => {
  let now = 0;
  const h = harness(() => now), c = h.cse, seen = [];
  c.setMode("auto");
  const ids = Array.from({length:5}, (_,i) => c.schedule(() => seen.push(i),"low"));
  for(let i=0;i<8;i++) {
    c.schedule(() => {
      now += 12;
      if(i===1) c.schedule(() => seen.push(5),"low");
    });
    if(i===2)c.cancel(ids[2]);
    h.run(i*16);
    assert.equal(seen.length,Math.max(0,i-2));
  }
  assert.deepEqual(seen,[0,1,3,4,5]);
  assert.equal(h.pending,null);
});

test("stopping during measurement cannot commit a stale frame after restart", () => {
  const h=harness(),c=h.cse,seen=[];
  c.schedulePipeline(()=>{c.stop();c.start({},"auto");c.schedule(()=>seen.push("fresh"));},
    null,()=>seen.push("stale"));
  c.schedule(()=>seen.push("stale mixed"));
  h.run();
  h.run(16);
  assert.deepEqual(seen,["fresh"]);
  assert.equal(c.snapshot().pendingTasks,0);
});

test("late host RAF at 120 Hz leaves paint time and resumes on the next fresh frame", () => {
  let now=0;
  const h=harness(()=>now), c=h.cse, seen=[];
  c.setMode("auto");
  for(let i=0;i<8;i++){c.schedule(()=>{});h.run(now=i*1000/120)}
  c.schedule(()=>seen.push("low"),"low");
  now=8*1000/120+6;
  h.run(8*1000/120);
  assert.deepEqual(seen,[]);
  assert.equal(c.snapshot().lateLowFrames,1);
  h.run(now=9*1000/120);
  assert.deepEqual(seen,["low"]);
  assert.equal(h.pending,null);
});

test("low queue respects live tier changes, FIFO age and off handover", () => {
  for (const [mode, wait] of [["quality",2],["auto",3],["performance",5],["off",0]]) {
    let now=0, completed=0;
    const h=harness(()=>now),c=h.cse;
    c.schedule(()=>completed++,"low");
    c.setMode(mode);
    for(let i=0;i<=wait;i++){
      now=i*16+14;
      h.run(i*16);
      assert.equal(completed,Number(i===wait),mode);
    }
    assert.equal(c.snapshot().lowPending,0);
    assert.equal(h.pending,null);
  }
  let now=15;
  const h=harness(()=>now),c=h.cse;
  c.setMode("performance");
  c.schedule(()=>{},"low");
  h.run(0);
  now+=16;h.run(16);
  c.setMode("quality");
  now+=16;h.run(32);
  assert.equal(c.snapshot().forcedLowTasks,1);
  assert.equal(h.pending,null);
});

test("adaptive high-refresh pressure recovers and resets on manual selection",async()=>{
  const load=async name=>(await import("../../src/engine/"+name+".js")).default;
  const common=(await load("common"))();
  const motion=(await load("motion"))({suppressed:()=>false,policy(){}},common,
    (await load("pose"))(common),(await load("compositor"))(),(await load("layers"))());
  let now=0;
  const core=initCse(geometry(),guard(),motion,resources(),style()).createCse({
    performance:{now:()=>now}, document:{visibilityState:"visible"}});
  core.start({},"auto");
  const sample=(ms,n)=>{
    for(let i=0;i<n;i++){
      now+=1000/240;
      core.motion.sampleFrame(ms,1000/240,1000/240);
    }
    return core.snapshot().lowPolicy.share;
  };
  assert.equal(sample(3,7),0.25);
  assert.equal(sample(3,4),0.18);
  now+=3100;
  assert.equal(sample(0.1,8),0.25);
  assert.equal(sample(0.1,8),0.35);
  assert.equal(sample(3,8),0.18);
  for(let i=0;i<25;i++){
    core.setMode("performance");
    assert.equal(sample(3,1),0.18);
    core.setMode("quality");
    assert.equal(sample(3,1),0.40);
    core.setMode("off");
    assert.equal(core.snapshot().lowPolicy,null);
    core.setMode("auto");
    assert.equal(core.snapshot().lowPolicy.share,0.35);
  }
  core.stop();
});

test("a promoted stream refresh keeps its id and runs once before background work",()=>{
  const h=harness(), c=h.cse, calls=[];
  c.schedule(()=>calls.push("low"),"low");
  const id=c.schedule(()=>calls.push("refresh"),"low");
  const frame=h.pending;
  assert.ok(c.promote(id));
  assert.ok(!c.promote(id));
  assert.equal(h.pending,frame);
  h.run();
  assert.deepEqual(calls,["refresh","low"]);
  assert.equal(h.pending,null);
});

test("composer ink shares one wakeup, skips stale text and cancels a queued frame",async()=>{
  const {createInputInk}=await import("../../src/engine/inputInk.js");
  let time=0, serial=0;
  const h=harness(()=>time), timers=new Map(), highlights=new Map();
  const ink=createInputInk({
    CSS:{highlights},Highlight:Set,StaticRange:class {constructor(v){Object.assign(this,v)}},
    setTimeout(fn){timers.set(++serial,fn);return serial},clearTimeout(id){timers.delete(id)}
  },h.cse,()=>time);
  const node={isConnected:true,data:"abcdefgh"};
  for(let i=0;i<8;i++) ink.add(node,i,node.data[i],45);
  function advance(){
    assert.equal(timers.size,1);
    const fn=[...timers.values()][0];
    timers.clear();
    time+=46;
    fn();
  }
  assert.equal(highlights.get("cs-typed-0").size,8);
  node.data="abcdefgX";
  advance();h.run(time);
  assert.equal(highlights.get("cs-typed-1").size,7);
  advance();h.run(time);
  assert.equal(highlights.get("cs-typed-2").size,7);
  advance();ink.clear();
  assert.equal(h.pending,null);
  assert.equal(highlights.size,0);
  assert.equal(timers.size,0);
  assert.equal(node.data,"abcdefgX");
});

test("composer ink staggers a multi-grapheme insertion instead of lighting the block at once",async()=>{
  const {createInputInk}=await import("../../src/engine/inputInk.js");
  let time=0, serial=0;
  const h=harness(()=>time), timers=new Map(), highlights=new Map();
  const ink=createInputInk({
    CSS:{highlights},Highlight:Set,StaticRange:class {constructor(v){Object.assign(this,v)}},
    setTimeout(fn){timers.set(++serial,fn);return serial},clearTimeout(id){timers.delete(id)}
  },h.cse,()=>time);
  const node={isConnected:true,data:"a\ud83d\udc68\u200d\ud83d\udc69\u200d\ud83d\udc67b"};
  ink.add(node,0,node.data,45);
  assert.equal(highlights.get("cs-typed-0").size,1,"only the first grapheme is painted at birth");
  assert.equal(timers.size,1,"the staged graphemes share one wake timer");

  // The next grapheme is born less than one full stage later.
  time=17.1;
  let fn=[...timers.values()][0]; timers.clear(); fn(); h.run(time);
  assert.equal(highlights.get("cs-typed-0").size,2,"the next grapheme joins the ink stage");

  // Let the rest of the block arrive and make sure every grapheme was placed.
  time=70;
  fn=[...timers.values()][0]; timers.clear(); fn(); h.run(time);
  const all=new Set(); for(const paint of highlights.values()) for(const range of paint) all.add(range);
  assert.equal(all.size,3,"a family emoji stays one cluster and no grapheme is lost");
  assert.deepEqual([...all].map(r=>[r.startOffset,r.endOffset]).sort((a,b)=>a[0]-b[0]),[[0,1],[1,9],[9,10]], "clusters are the three expected spans");
  ink.clear();
  assert.equal(highlights.size,0);
});

test("stream created before engine start refreshes on attach, releases pressure and stays off after detach",async()=>{
  const {default:initStream}=await import("../../src/engine/stream.js");
  const {default:initCommon}=await import("../../src/engine/common.js");
  const {default:initSelectors}=await import("../../src/engine/selectors.js");
  let now=0, tick, pressure=0, signal, alarm;
  const env={performance:{now:()=>now},document:{querySelectorAll:()=>[]},
    requestAnimationFrame(fn){tick=fn;return 1},cancelAnimationFrame(){tick=null},
    setTimeout(fn){alarm=fn;return 1},clearTimeout(){alarm=null}};
  const c=api.createCse(env),common=initCommon();
  c.motion.pressure=()=>pressure;
  c.motion.onPressure=fn=>{signal=fn;return ()=>{signal=null}};
  const stream=initStream(common,api,initSelectors(common)).createStreamCore(env,c,()=>({}));
  const bus={subscribe:()=>()=>{}};
  c.start({},"auto");
  const off=stream.attach(bus);
  tick(now);tick=null;
  assert.equal(stream.snapshot().flushes,1);
  signal(pressure=1);
  for(let i=0;i<8;i++)signal(pressure);
  assert.equal(stream.snapshot().backpressure,1);
  signal(pressure=2);
  assert.equal(stream.snapshot().backpressure,2);
  signal(pressure=0);now=700;alarm();alarm=null;
  assert.equal(stream.snapshot().backpressure,0);
  signal(pressure=2);signal(pressure=0);
  off();stream.refresh();
  assert.equal(signal,null);
  assert.equal(alarm,null);
  assert.equal(tick,null);
  stream.attach(bus);tick(now);
  assert.equal(stream.snapshot().flushes,2);
  stream.dispose();c.stop();
});

test("automatic frame overload preserves CSS motion and respects real suppression", async () => {
  const load = async name => (await import("../../src/engine/"+name+".js")).default;
  const common = (await load("common"))();
  const policies = [], attrs = new Map();
  const root = {hasAttribute:k=>attrs.has(k),getAttribute:k=>attrs.get(k),
    setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k)};
  let now=0, suppressed=false;
  const motion=(await load("motion"))({suppressed:()=>suppressed,policy:v=>policies.push(v)},common,
    (await load("pose"))(common),(await load("compositor"))(),(await load("layers"))())
    .createMotionCore({performance:{now:()=>now},document:{documentElement:root}},()=>"auto");
  motion.start();
  for(let i=0;i<80;i++){now+=45;motion.sampleFrame(14,16,45);}
  assert.equal(motion.pressure(),2);
  assert.deepEqual(policies,["limited"]);
  assert.equal(motion.snapshot().decorationCap,8);
  suppressed=true;motion.refresh();
  assert.equal(motion.snapshot().cssPolicy,"quiet");
  suppressed=false;motion.refresh();
  now+=3200;
  for(let i=0;i<16;i++)motion.sampleFrame(1,16,16);
  assert.deepEqual(policies,["limited","quiet","limited",null]);
  motion.stop();
  assert.equal(attrs.size,0);
});

test("feature clocks share one browser frame, prioritize interaction after the pipeline and reset with the engine",()=>{
  const h=harness(), seen=[];
  const engine=h.cse;
  const ports=engine.frames;
  for(const name of ["stream","process","icons","switches","sidebar"])
    ports[name].requestAnimationFrame(time=>seen.push(name+time));
  engine.schedulePipeline(()=>seen.push("read"),()=>{},()=>seen.push("write"));
  assert.equal(engine.snapshot().pendingTasks,6);
  h.run(17);
  assert.deepEqual(seen,["read","write","switches17","sidebar17","stream17","process17","icons17"]);
  assert.equal(engine.snapshot().inputFrames,1);
  assert.equal(engine.snapshot().pendingTasks,0);
  assert.equal(engine.snapshot().frameRequests.process,1);
  ports.stream.requestAnimationFrame(()=>seen.push("stale"));
  engine.stop();
  assert.equal(h.pending,null);
  assert.equal(ports.stream.requestAnimationFrame(()=>{}),0);
  engine.start({},"performance");
  assert.equal(engine.snapshot().load,1);
  assert.equal(engine.snapshot().frameRequests.stream,0);
  const id=ports.sidebar.requestAnimationFrame(()=>seen.push("stale"));
  engine.setMode("off");
  ports.sidebar.cancelAnimationFrame(id);
  assert.equal(h.pending,null);
  const direct=ports.icons.requestAnimationFrame(()=>seen.push("direct"));
  engine.setMode("auto");
  ports.icons.cancelAnimationFrame(direct);
  assert.equal(h.pending,null);
  assert.equal(engine.snapshot().pendingTasks,0);
  engine.stop();
});

test("mode listeners do not duplicate refreshes or outlive a CSE generation",()=>{
  const h=harness(), modes=[];
  const off=h.cse.onMode(mode=>modes.push(mode));
  h.cse.setMode("performance");
  h.cse.setMode("performance");
  off();
  h.cse.setMode("quality");
  h.cse.onMode(mode=>modes.push(mode));
  h.cse.stop();h.cse.start({},"auto");h.cse.setMode("off");
  assert.deepEqual(modes,["performance"]);
  h.cse.stop();
});

test("cancelling a queued input callback and deferring nested input keep frame order",()=>{
  const h=harness(),engine=h.cse,seen=[];
  const {sidebar,switches,stream}=engine.frames;
  const cancelled=sidebar.requestAnimationFrame(()=>seen.push("stale"));
  switches.requestAnimationFrame(()=>{
    seen.push("switch");
    sidebar.requestAnimationFrame(()=>seen.push("next"));
  });
  sidebar.cancelAnimationFrame(cancelled);
  stream.requestAnimationFrame(()=>seen.push("stream"));
  h.run(16);
  assert.deepEqual(seen,["switch","stream"]);
  h.run(32);
  assert.deepEqual(seen,["switch","stream","next"]);
  assert.equal(engine.snapshot().inputFrames,2);
  assert.equal(engine.snapshot().pendingTasks,0);
  engine.stop();
});

function desktopHarness({hidden=false, focused=true, mode="auto"}={}) {
  const frames = new Map(), timers = new Map(), listeners = new Set();
  let stamp = 0, serial = 0;
  function target() {
    const handlers = new Map();
    return {
      addEventListener(type, fn, opts) {
        handlers.set(type, fn);
        listeners.add(fn);
      },
      removeEventListener(type, fn) {
        if (handlers.get(type) === fn) handlers.delete(type);
        listeners.delete(fn);
      },
      emit(type) { handlers.get(type)?.(); },
    };
  }
  const doc = {...target(),body:{},hidden,hasFocus:()=>focused};
  const env = {...target(),document:doc,performance:{now:()=>stamp},console,
    requestAnimationFrame(fn) { frames.set(serial, fn); return serial++; },
    cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(fn,delay) { timers.set(serial,{fn, due:stamp+delay}); return serial++; },
    clearTimeout(id) { timers.delete(id); },
  };
  const engine=api.createCse(env);
  const stop=engine.start({},mode);
  function step(ms=5) {
    stamp+=ms;
    const ready=[...frames];
    for (const [id,{fn,due}] of [...timers]) if (due<=stamp && timers.delete(id)) fn();
    for (const [id,fn] of ready) if (frames.delete(id)) fn(stamp);
    assert.ok(frames.size+timers.size<=1,"the clock owns at most one wakeup");
  }
  return {engine,stop,step,frames,timers,env,doc,listeners};
}
for (const mode of ["auto","quality","performance","off"]) {
  test("desktop suspension cancels frame id 0, retains the queue and respects both gates in "+mode,()=>{
    const {engine,stop,step,frames,timers,env,doc,listeners}=desktopHarness({mode});
    let calls=0;
    const events=[];
    engine.onActivity(paused=>events.push(paused));
    engine.schedule(()=>calls++);
    assert.ok(frames.has(0));
    const stale=frames.get(0);
    env.emit("blur");
    assert.equal(frames.size+timers.size,0);
    assert.equal(engine.schedule(()=>calls++),0);
    stale(1);
    doc.hidden=true;
    doc.emit("visibilitychange");
    env.emit("focus");
    step();
    assert.equal(calls,0);
    doc.hidden=false;
    doc.emit("visibilitychange");
    step();
    assert.equal(calls,1);
    env.emit("pagehide");
    env.emit("focus");
    assert.equal(engine.schedule(()=>calls++),0);
    env.emit("pageshow");
    assert.deepEqual(events,[true,false,true,false]);
    engine.schedule(()=>calls++);
    stop();
    step();
    assert.equal(calls,1);
    assert.equal(listeners.size+timers.size+frames.size,0);
  });
}
test("initially backgrounded webview stays dormant, input wakes a capped 200 Hz loop",()=>{
  const {engine,stop,step,frames,timers,env,doc,listeners}=desktopHarness({hidden:true,focused:false});
  let count=0;
  const loop=()=>{count++;engine.schedule(loop)};
  doc.hidden=false;
  doc.emit("visibilitychange");
  assert.equal(engine.schedule(loop),0);
  env.emit("focus");
  step(19990);
  engine.schedule(loop);
  step();
  assert.equal(count,1);
  for (let i=0;i<200;i++) step();
  assert.ok(count-1>0 && count-1<=30);
  assert.ok(engine.snapshot().desktop.idle);
  for (let i=0; i<10 && !timers.size; i++) step();
  assert.equal(timers.size,1);
  const before=count;
  doc.emit("wheel");
  assert.equal(timers.size,0);
  assert.equal(frames.size,1);
  for (let i=0;i<200;i++) step();
  assert.equal(count-before,200);
  step(20001);
  assert.equal(timers.size,1);
  env.emit("blur");
  assert.equal(frames.size+timers.size,0);
  stop();
  assert.equal(listeners.size+timers.size+frames.size,0);
});
