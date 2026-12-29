import test from "node:test";
import assert from "node:assert/strict";
import initCommon from "../../src/engine/common.js";
import initStream from "../../src/engine/stream.js";

function makeStreamFixture({ motionScale = 1, pressure = 0, replySpark = true, host, ResizeObserver } = {}) {
  let nowMs = 1000;
  let frameSeq = 0;
  const pipelines = new Map();
  const listeners = new Map();

  function makeNode(tag, attrs = {}) {
    const attrMap = new Map(Object.entries(attrs).map(([k, v]) => [k, String(v)]));
    const node = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      isConnected: true,
      parentElement: null,
      children: [],
      scrollTop: 0,
      scrollHeight: 600,
      clientHeight: 600,
      style: { setProperty() {}, removeProperty() {} },
      getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
      hasAttribute: (k) => attrMap.has(k),
      setAttribute: (k, v) => attrMap.set(k, String(v)),
      removeAttribute: (k) => attrMap.delete(k),
      append(...children) { for (const child of children) this.appendChild(child); },
      addEventListener() {},
      appendChild(child) {
        child.parentElement = this;
        this.children.push(child);
        return child;
      },
      contains(target) {
        let cur = target;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      matches(sel) {
        return String(sel)
          .split(",")
          .some((part) => {
            const trimmed = part.trim();
            if (!trimmed) return false;
            if (trimmed.includes(":not(")) {
              const idx = trimmed.indexOf(":not(");
              const base = trimmed.slice(0, idx);
              const neg = trimmed.slice(idx + 5, trimmed.lastIndexOf(")"));
              if (base && !this.matches(base)) return false;
              return !this.matches(neg);
            }
            const attrRe = /\[([^\]=]+)(?:="([^"]*)")?\]/g;
            let matchedAny = false;
            let match;
            while ((match = attrRe.exec(trimmed))) {
              matchedAny = true;
              const val = this.getAttribute(match[1]);
              if (val === null) return false;
              if (match[2] !== undefined && val !== match[2]) return false;
            }
            return matchedAny;
          });
      },
      closest(sel) {
        let cur = this;
        while (cur) {
          if (cur.matches(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (el) => {
          for (const child of el.children) {
            if (child.matches(sel)) out.push(child);
            walk(child);
          }
        };
        walk(this);
        return out;
      },
      querySelector(sel) {
        return this.querySelectorAll(sel)[0] || null;
      },
      getBoundingClientRect() {
        return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 };
      },
    };
    return node;
  }

  const root = makeNode("html");
  const body = makeNode("body");
  root.appendChild(body);
  const scope = makeNode("div", { "data-slot": "main.conversation", "data-conversation-session": "sess-1" });
  const scroller = makeNode("div", { "data-conversation-scroll": "true" });
  const running = makeNode("div", { "data-chat-running": "true" });
  const response = makeNode("div", {
    "data-chat-flow-kind": "assistant-step",
    "data-chat-group-part": "response",
  });
  scroller.appendChild(response);
  scroller.appendChild(running);
  scope.appendChild(scroller);
  body.appendChild(scope);

  const doc = {
    visibilityState: "visible",
    documentElement: root,
    body,
    querySelectorAll: (sel) => body.querySelectorAll(sel),
    querySelector: (sel) => body.querySelector(sel),
    createElement: (tag) => makeNode(tag),
  };

  function makeScope() {
    const cleanups = [];
    return {
      own(fn) {
        cleanups.push(fn);
      },
      listen(target, type, fn) {
        const key = `${type}`;
        if (!listeners.has(key)) listeners.set(key, new Set());
        listeners.get(key).add(fn);
        cleanups.push(() => listeners.get(key)?.delete(fn));
      },
      dispose() {
        for (const fn of cleanups.splice(0).reverse()) {
          try {
            fn();
          } catch {}
        }
      },
    };
  }

  let mode="auto", modeListener;
  const cse = {
    onMode(fn){modeListener=fn;return ()=>modeListener=null},
    load:()=>mode==="performance"?1:mode==="auto"?pressure:0,
    motion: {pressure: () => pressure},
    enabled: () => mode!=="off",
    guard: {
      boundary: () => ({
        run: (fn) => fn(),
      }),
    },
    resources: { scope: makeScope },
    geometry: {
      scroll: (el) => ({
        top: el.scrollTop,
        clientHeight: el.clientHeight,
        height: el.scrollHeight,
      }),
      invalidate() {},
    },
    style: {
      property: (el,k,v) => el.style.setProperty(k,v),
      attribute: (el, k, v) => el.setAttribute(k, v),
      removeAttribute: (el, k) => el.removeAttribute(k),
      toggleAttribute: (el, k, on) => (on ? el.setAttribute(k, "") : el.removeAttribute(k)),
    },
    schedule: (fn) => {
      const id = ++frameSeq;
      pipelines.set(id, { read: () => null, compute: () => null, write: fn });
      return id;
    },
    schedulePipeline: (read, compute, write) => {
      const id = ++frameSeq;
      pipelines.set(id, { read, compute, write });
      return id;
    },
    cancel: (id) => pipelines.delete(id),
  };

  const env = {
    CSS:{escape:String},
    ResizeObserver,
    document: doc,
    performance: { now: () => nowMs },
    getComputedStyle: (el) => ({ overflowY: el?.overflowY || "visible" }),
    setTimeout: (fn) => {
      const id = ++frameSeq;
      pipelines.set(id, { read: () => null, compute: () => null, write: fn });
      return id;
    },
    clearTimeout: (id) => pipelines.delete(id),
  };

  const common = initCommon();
  const selectors = {
    RESPONSE_SELECTOR: '[data-chat-flow-kind="assistant-step"][data-chat-group-part="response"]',
    TAIL_ATTR: "data-claude-tail",
    nodesMatchSelector: (list, sel) => Array.from(list || []).some((n) => n?.matches?.(sel)),
  };
  const streamMod = initStream(common, { MUTATION_ATTR: 2, MUTATION_CHILD: 1 }, selectors);
  let currentScale = motionScale;
  let onScrollCb = null;
  let resetCalls = 0;
  let userDetached = false;
  const spatial = {
    scrollState: (el) => ({
      userDetached,
      height: el.scrollHeight,
      remaining: Math.max(0, el.scrollHeight - el.clientHeight - el.scrollTop),
    }),
    onScroll: (cb) => {
      onScrollCb = cb;
      return () => (onScrollCb = null);
    },
    onLayoutShift: () => () => {},
    registerRegion: () => () => {},
    resetScrollFollow: () => {
      resetCalls++;
    },
  };
  const core = streamMod.createStreamCore(
    env,
    cse,
    () => ({ replySpark }),
    () => {},
    () => {},
    { motionScale: () => currentScale },
    spatial,
  );

  core.attach({ subscribe: () => () => {} },host);
  function stepFrame(dt = 16) {
    nowMs += dt;
    const batch = [...pipelines.entries()];
    pipelines.clear();
    for (const [, job] of batch) {
      const measured = job.read ? job.read() : null;
      const computed = job.compute ? job.compute(measured) : measured;
      if (job.write) job.write(computed);
    }
    return batch.length;
  }

  function emit(type, event) {
    for (const fn of [...(listeners.get(type) || [])]) fn(event);
  }

  function triggerScroll() {
    onScrollCb?.(scroller, spatial.scrollState(scroller));
  }

  return {
    core,
    doc,
    scope,
    scroller,
    running,
    response,
    stepFrame,
    emit,
    triggerScroll,
    setMode(next){mode=next;modeListener?.(mode)},
    setUserDetached: (val) => (userDetached = val),
    getResetCalls: () => resetCalls,
    makeNode,
    setMotionScale: (val) => (currentScale = val),
  };
}

test("stream auto-engages critically-damped spring follow and converges smoothly to bottom", () => {
  const f = makeStreamFixture({ motionScale: 1 });
  f.scroller.scrollHeight = 1000;
  f.scroller.clientHeight = 600;
  f.scroller.scrollTop = 320; // remaining = 80px (within auto-spring range 2..180px)

  f.core.refresh();
  f.stepFrame(16);
  const startSnap = f.core.snapshot();
  assert.equal(startSnap.streaming, true, "stream is live");
  assert.equal(startSnap.activeChase, true, "spring follow auto-engaged");

  const positions = [f.scroller.scrollTop];
  for (let idx = 0; idx < 45; idx++) {
    f.stepFrame(16);
    positions.push(f.scroller.scrollTop);
    if (!f.core.snapshot().activeChase) break;
  }
  assert.equal(f.scroller.scrollTop, 400, "spring converged to targetTop");
  assert.ok(positions.length > 4, "took multiple smooth frames rather than snapping");
  for (let idx = 1; idx < positions.length; idx++) {
    assert.ok(positions[idx] >= positions[idx - 1], "scrollTop progresses monotonically without overshoot");
  }
  assert.ok(f.core.snapshot().followCompleted >= 1);
  f.core.dispose();
});

test("upward wheel and PageUp detach spring follow while reduced-motion snaps immediately", () => {
  const f = makeStreamFixture({ motionScale: 1 });
  f.scroller.scrollHeight = 1000;
  f.scroller.clientHeight = 600;
  f.scroller.scrollTop = 300; // remaining = 100px

  f.core.refresh();
  f.stepFrame(16);
  assert.equal(f.core.snapshot().activeChase, true);

  // Upward wheel detaches the active spring chase cleanly.
  f.setUserDetached(true);
  f.emit("wheel", { deltaY: -24, target: f.scroller });
  assert.equal(f.core.snapshot().activeChase, false);
  assert.ok(f.core.snapshot().followInterrupted >= 1);

  // Reduced motion snaps directly without multi-frame chase.
  f.setUserDetached(false);
  f.setMotionScale(0);
  f.scroller.scrollTop = 340;
  f.scroller.scrollHeight = 1000;
  f.core.refresh();
  f.stepFrame(16);
  assert.equal(f.scroller.scrollTop, 400);
  f.core.dispose();
});

test("PageUp detaches active spring chase while nested scrollable wheel does not", () => {
  const f = makeStreamFixture({ motionScale: 1 });
  const nested = f.makeNode("div");
  nested.scrollHeight = 400;
  nested.clientHeight = 120;
  nested.scrollTop = 80;
  f.scroller.appendChild(nested);
  f.scroller.scrollHeight = 1000;
  f.scroller.clientHeight = 600;
  f.scroller.scrollTop = 310;

  f.core.refresh();
  f.stepFrame(16);
  assert.equal(f.core.snapshot().activeChase, true);

  // PageUp on scroller detaches the active chase.
  f.setUserDetached(true);
  f.emit("keydown", {
    key: "PageUp",
    isComposing: false,
    target: f.scroller,
  });
  assert.equal(f.core.snapshot().activeChase, false);
  assert.ok(f.core.snapshot().followInterrupted >= 1);

  // Re-engage chase; an upward wheel inside a scrollable nested pane stays
  // with that pane, while one on the conversation scroller still detaches.
  f.setUserDetached(false);
  f.scroller.scrollTop = 320;
  f.core.refresh();
  f.stepFrame(16);
  assert.equal(f.core.snapshot().activeChase, true);
  nested.overflowY = "auto";
  const interrupted = f.core.snapshot().followInterrupted;
  f.emit("wheel", { deltaY: -24, target: nested });
  assert.equal(f.core.snapshot().activeChase, true, "a scrollable nested pane keeps its wheel");
  assert.equal(f.core.snapshot().followInterrupted, interrupted);
  f.setUserDetached(true);
  f.emit("wheel", { deltaY: -24, target: f.scroller });
  assert.equal(f.core.snapshot().activeChase, false, "the conversation scroller still detaches on wheel");
  assert.equal(f.core.snapshot().followInterrupted, interrupted + 1);

  // Re-engage chase and advance with growing content to exercise velocity tracking.
  f.setUserDetached(false);
  f.scroller.scrollTop = 320;
  f.core.refresh();
  f.stepFrame(16);
  assert.equal(f.core.snapshot().activeChase, true);
  f.scroller.scrollHeight = 1060;
  f.stepFrame(16);
  f.scroller.scrollHeight = 1100;
  f.stepFrame(16);
  assert.ok(f.scroller.scrollTop > 320, "spring tracks growing stream content");
  f.core.dispose();
});

test("stream core exposes phase, active scopes and state subscribers", () => {
  const f = makeStreamFixture({ motionScale: 1 });
  f.scroller.scrollHeight = 1000;
  f.scroller.clientHeight = 600;
  f.scroller.scrollTop = 320;
  f.core.refresh();
  f.stepFrame(16);
  assert.equal(f.core.isStreaming(), true);
  assert.equal(f.core.getPhase(f.scope), "live");
  assert.equal(f.core.getPhase(f.response), "idle");
  const active = f.core.getActiveScopes();
  assert.equal(active.length, 1);
  assert.equal(active[0].scope, f.scope);
  assert.equal(active[0].phase, "live");
  assert.equal(active[0].scroller, f.scroller);
  let seen = null;
  const stop = f.core.subscribe((state) => {
    seen = state;
  });
  f.running.removeAttribute("data-chat-running");
  f.core.refresh();
  f.stepFrame(16);
  assert.ok(seen, "state change reaches subscribers");
  assert.equal(seen.streaming, false);
  assert.equal(f.core.isStreaming(), false);
  stop();
  let later = null;
  f.core.subscribe((state) => (later = state));
  seen = null;
  f.core.notifyNativeReveal();
  f.stepFrame(16);
  f.core.setLegacyScan(() => {});
  f.core.setLegacyScan(null);
  f.core.setOnFailure(() => {});
  f.core.setOnFailure(null);
  assert.notEqual(later, null, "second subscriber is notified");
  f.core.dispose();
});

test("native reveal notifications count each node once and fall back for scope-level reveals", () => {
  const f = makeStreamFixture({ motionScale: 1 });
  const node = f.makeNode("div");
  assert.equal(f.core.notifyNativeReveal(node), true);
  assert.equal(node.getAttribute("data-claude-stream-reveal"), "in");
  assert.equal(f.core.notifyNativeReveal(node), false);
  assert.equal(f.core.snapshot().nativeReveals, 1);
  assert.equal(f.core.notifyNativeReveal(), true);
  assert.equal(f.core.snapshot().nativeReveals, 2);
  f.stepFrame(16);
  f.setMotionScale(0);
  const skipped = f.makeNode("div");
  f.core.notifyNativeReveal(skipped);
  assert.equal(skipped.getAttribute("data-claude-stream-reveal"), null);
  f.core.dispose();
});

test("change records coalesce, schedule a flush and fall back to a full scan", () => {
  const f = makeStreamFixture({ motionScale: 1 });
  f.scroller.scrollHeight = 1000;
  f.scroller.clientHeight = 600;
  f.scroller.scrollTop = 320;
  f.core.refresh();
  f.stepFrame(16);
  const before = f.core.snapshot();
  const record = { type: "attributes", attributeName: "data-chat-group-part", target: f.response };
  f.core.change([record]);
  f.core.change([record]);
  assert.equal(f.core.snapshot().coalescedChanges, before.coalescedChanges + 1);
  f.stepFrame(16);
  assert.equal(f.core.snapshot().flushes, before.flushes + 1);
  const afterValid = f.core.snapshot();
  f.core.change([{ type: "attributes", attributeName: "data-slot", target: f.scope }]);
  f.stepFrame(16);
  assert.equal(f.core.snapshot().flushes, afterValid.flushes + 1);
  const afterInvalid = f.core.snapshot();
  f.core.change([{ type: "childList", addedNodes: [f.response], removedNodes: [], target: f.scope }]);
  f.stepFrame(16);
  assert.equal(f.core.snapshot().flushes, afterInvalid.flushes + 1);
  f.core.dispose();
});

test("heavy rendering pressure still follows a growing reply without snapping",()=>{
  const f=makeStreamFixture({pressure:2});
  Object.assign(f.scroller,{scrollTop:250,clientHeight:600,scrollHeight:1000});
  f.core.refresh();
  f.stepFrame();
  f.stepFrame(32);
  assert.equal(f.core.snapshot().backpressure,2);
  assert.ok(f.scroller.scrollTop>250 && f.scroller.scrollTop<400);
  f.scroller.scrollHeight+=60;
  for(let frame=0;frame<25;frame++){
    const before=f.scroller.scrollTop;
    f.stepFrame(32);
    assert.ok(f.scroller.scrollTop>=before && f.scroller.scrollTop<=460);
  }
  assert.equal(f.scroller.scrollTop,460);
  assert.equal(f.core.snapshot().activeChase,false);
  f.core.dispose();
});

test("a long growing answer never trips the stationary target timeout",()=>{
  const f=makeStreamFixture({});
  Object.assign(f.scroller,{scrollTop:320,clientHeight:600,scrollHeight:1000});
  f.core.refresh();
  f.stepFrame();
  for(let i=0;i<340;i++){
    f.scroller.scrollHeight+=6;
    f.stepFrame();
    assert.ok(f.core.snapshot().activeChase);
    assert.ok(f.scroller.scrollTop < f.scroller.scrollHeight-600);
  }
  for(let i=0;i<90;i++) f.stepFrame();
  assert.equal(f.scroller.scrollTop,f.scroller.scrollHeight-600);
  f.core.dispose();
});

test("integer scroll positions converge at 144 Hz without waiting for timeout",()=>{
  const f=makeStreamFixture({});
  let top=394;
  Object.defineProperty(f.scroller,"scrollTop",{get:()=>top,set:v=>{top=Math.round(v)}});
  f.scroller.scrollHeight=1000;
  f.core.refresh();
  for(let i=0;i<90;i++) f.stepFrame(1000/144);
  assert.equal(top,400);
  f.core.dispose();
});

test("large block growth follows only when previously at the bottom",()=>{
  for(const detached of [false,true]){
    const f=makeStreamFixture({});
    Object.assign(f.scroller,{scrollHeight:1000,scrollTop:400});
    f.core.refresh();
    f.stepFrame();
    f.setUserDetached(detached);
    f.scroller.scrollHeight+=550;
    f.triggerScroll();
    f.stepFrame();
    assert.equal(f.core.snapshot().activeChase,!detached);
    f.core.dispose();
  }
});

test("a live reply resize wakes idle follow and releases the observer on dispose",()=>{
  const observed=new Set();
  let notify;
  const f=makeStreamFixture({ResizeObserver:class {
    constructor(fn){notify=fn}
    observe(el){observed.add(el)}
    unobserve(el){observed.delete(el)}
    disconnect(){observed.clear()}
  }});
  f.core.refresh();
  f.stepFrame();
  assert.ok(observed.has(f.response));
  assert.equal(f.core.snapshot().activeChase,false);
  f.scroller.scrollHeight+=400;
  notify();
  assert.ok(f.core.snapshot().activeChase);
  for(let i=0;i<90;i++) f.stepFrame();
  assert.equal(f.scroller.scrollTop,400);
  f.scroller.scrollHeight+=500;
  notify();
  assert.ok(f.core.snapshot().activeChase);
  f.emit("wheel",{deltaY:-30,target:f.scroller});
  assert.equal(f.core.snapshot().activeChase,false);
  f.core.dispose();
  assert.equal(observed.size,0);
  notify();
  assert.equal(f.core.snapshot().activeChase,false);
});

test("ending a response drops its bottom anchor before the next run",()=>{
  const f=makeStreamFixture();
  Object.assign(f.scroller,{scrollHeight:1000,scrollTop:400});
  f.core.refresh();
  f.stepFrame();
  f.running.removeAttribute("data-chat-running");
  f.core.refresh();
  f.stepFrame();
  f.scroller.scrollHeight+=900;
  f.running.setAttribute("data-chat-running","true");
  f.core.refresh();
  f.stepFrame();
  assert.equal(f.core.snapshot().activeChase,false);
  f.core.dispose();
});

test("fractional upward input protects reading before scroll lands, including idle gaps",()=>{
  for (const gap of [0,60]) {
    const f=makeStreamFixture();
    Object.assign(f.scroller,{scrollHeight:1000,scrollTop:400-gap});
    f.core.refresh(); f.stepFrame();
    f.emit("wheel",{deltaY:-.5,target:f.response});
    f.scroller.scrollHeight+=50;
    f.triggerScroll(); f.stepFrame();
    assert.equal(f.core.snapshot().activeChase,false);
    for(let i=0;i<30;i++) f.stepFrame();
    f.triggerScroll();
    assert.equal(f.scroller.scrollTop,400-gap);
    assert.equal(f.core.snapshot().activeChase,false);
    f.scroller.scrollTop=445;
    f.triggerScroll();
    assert.equal(f.core.snapshot().activeChase,true);
    f.core.dispose();
  }
});

test("zoom and nested keyboard navigation leave the outer spring alone",()=>{
  const f=makeStreamFixture();
  Object.assign(f.scroller,{scrollHeight:1000,scrollTop:320});
  const box=f.makeNode("div");
  Object.assign(box,{overflowY:"auto",scrollTop:20,scrollHeight:900});
  f.scroller.appendChild(box);
  f.core.refresh();f.stepFrame();
  f.emit("wheel",{deltaY:-18,ctrlKey:true,target:f.response});
  f.emit("keydown",{key:"PageUp",target:box});
  assert.ok(f.core.snapshot().activeChase);
  f.core.dispose();
});

test("large process inserts accelerate gradually and do not snap at 4.2 seconds",()=>{
  for (const dt of [1000/144,1000/60,32]) {
    const f=makeStreamFixture();
    f.core.refresh();f.stepFrame(dt);
    f.scroller.scrollHeight+=8100;
    f.triggerScroll();
    let peak=0,first=0;
    for(let i=0;i<8000/dt;i++){
      const before=f.scroller.scrollTop;
      f.stepFrame(dt);
      const step=f.scroller.scrollTop-before;
      if (!i) first=step;
      peak=Math.max(peak,step);
      assert.ok(step>=0 && step<=1.5*dt+1.51);
    }
    assert.ok(first<peak/2);
    assert.equal(f.scroller.scrollTop,8100);
    f.core.dispose();
  }
});

test("active selection stops a chase and prevents a resize restart",()=>{
  const f=makeStreamFixture();
  Object.assign(f.scroller,{scrollHeight:1000,scrollTop:320});
  f.core.refresh();f.stepFrame();
  f.doc.getSelection=()=>({isCollapsed:false});
  f.stepFrame(); f.triggerScroll(); f.stepFrame();
  assert.equal(f.scroller.scrollTop,320);
  assert.equal(f.core.snapshot().activeChase,false);
  f.core.dispose();
});

test("the outer process box owns resize notification while reasoning is capped",()=>{
  const watched=new Set();
  const f=makeStreamFixture({ResizeObserver:class {
    observe(el){watched.add(el)}
    unobserve(el){watched.delete(el)}
    disconnect(){watched.clear()}
  }});
  const box=f.makeNode("div",{"data-step-process":""});
  const row=box.appendChild(f.makeNode("div"));
  const stop=f.core.watchReasoning(row);
  assert.ok(watched.has(box) && !watched.has(row));
  stop();
  assert.ok(!watched.has(box));
  f.core.dispose();
});

test("turning off the response spark keeps the live resize watch across refreshes",()=>{
  const observed=new Set();
  const f=makeStreamFixture({replySpark:false,ResizeObserver:class {
    observe(row){observed.add(row)}
    unobserve(row){observed.delete(row)}
    disconnect(){observed.clear()}
  }});
  for(let i=0;i<3;i++){f.core.refresh();f.stepFrame()}
  assert.ok(observed.has(f.response));
  f.core.dispose();
  assert.equal(observed.size,0);
});

test("a shared process box stays observed until the last reasoning row leaves",()=>{
  const watched=new Set();
  const f=makeStreamFixture({ResizeObserver:class {
    observe(el){watched.add(el)}
    unobserve(el){watched.delete(el)}
    disconnect(){watched.clear()}
  }});
  const box=f.makeNode("div",{"data-step-process":""});
  const bind=()=>f.core.watchReasoning(box.appendChild(f.makeNode("div")));
  const a=bind(), b=bind();
  a();a();
  assert.ok(watched.has(box));
  b();
  assert.equal(watched.size,0);
  f.core.dispose();
});

test("PageUp on the document in a quiet frame protects the only live pane",()=>{
  const f=makeStreamFixture();
  Object.assign(f.scroller,{scrollHeight:1000,scrollTop:400});
  f.core.refresh();f.stepFrame();
  f.emit("keydown",{key:"PageUp",target:f.doc.body});
  f.scroller.scrollHeight+=70;
  f.triggerScroll();
  assert.equal(f.core.snapshot().activeChase,false);
  f.core.dispose();
});

test("a wheel event at the very top cannot strand the first short reply",()=>{
  const f=makeStreamFixture();
  f.core.refresh();f.stepFrame();
  f.emit("wheel",{target:f.response,deltaY:-1});
  f.stepFrame(260);
  f.scroller.scrollHeight+=90;
  f.triggerScroll();
  assert.ok(f.core.snapshot().activeChase);
  f.core.dispose();
});

test("live follow detaches on CSE shutdown and rediscovers the row on re-enable",()=>{
  const f=makeStreamFixture();
  Object.assign(f.scroller,{scrollTop:310,scrollHeight:1000});
  f.core.refresh(); f.stepFrame();
  assert.equal(f.core.snapshot().activeChase,true);
  f.setMode("off"); f.stepFrame();
  assert.equal(f.core.snapshot().activeChase,false);
  assert.equal(f.scroller.scrollTop,310);
  f.setMode("performance"); f.stepFrame();
  assert.equal(f.core.frameLoad(),1);
  assert.equal(f.core.snapshot().activeChase,true);
  f.setMode("quality");
  assert.equal(f.core.frameLoad(),0);
  f.core.dispose();
  f.setMode("auto");
  assert.equal(f.stepFrame(),0);
});

test("retained DSH chat wakes one CSE pane only on turn transitions and detaches on mode change",()=>{
  const session={sessionId:"sess-1"};
  let turn=0,notify,off=0;
  const view={
    openTurn:{getSnapshot:()=>turn,subscribe(fn){notify=fn;return ()=>off++}},
    target:()=>({getSnapshot:()=>({order:["u","a"],nodes:{get:key=>({kind:key==="u"?"user":"assistant-step"})}})})
  };
  const host={get:key=>key==="sessions"?{binding:()=>session}:{binding:()=>view}};
  const f=makeStreamFixture({host});
  f.response.setAttribute("data-chat-node-key","a");
  const user=f.makeNode("div",{"data-chat-node-key":"u","data-chat-flow-kind":"user"});
  f.scroller.appendChild(user);
  f.core.refresh();f.stepFrame();
  const snapshot=()=>f.core.snapshot().chatBinding;
  assert.equal(snapshot().hits,1);
  const start=f.core.snapshot().flushes;
  notify();notify();f.stepFrame();
  assert.equal(f.core.snapshot().flushes,start);
  turn=1;notify();turn=2;notify();f.stepFrame();
  assert.equal(f.core.snapshot().flushes,start+1);
  assert.equal(snapshot().reused,2);
  assert.equal(snapshot().signals,2);
  f.setMode("off");f.stepFrame();
  assert.equal(off,1);
  notify();assert.equal(f.stepFrame(),0);
  f.setMode("auto");f.stepFrame();
  assert.equal(snapshot().panes,1);
  f.core.dispose();
  assert.equal(off,2);
});

test("DSH owns its native viewport both at the tail and when the reader scrolls up",()=>{
  const f=makeStreamFixture();
  const view=f.makeNode("div",{"data-chat-following-tail":""});
  const list=f.makeNode("div"),flow=f.makeNode("div",{"data-chat-flow":""});
  const spacer=f.makeNode("div",{"data-chat-turn-spacer":""});
  f.scroller.children.length=0;
  flow.append(f.response,f.running);
  list.append(flow,spacer);
  list.lastElementChild=spacer;
  view.append(list);
  f.scroller.append(view);
  f.scroller.scrollHeight=1000;
  f.scroller.scrollTop=320;
  f.core.refresh();f.stepFrame();
  assert.equal(f.core.snapshot().activeChase,false);
  assert.equal(f.core.snapshot().nativeViewportReads,1);
  assert.equal(f.scope.getAttribute("data-claude-scroll-follow"),"following");
  view.removeAttribute("data-chat-following-tail");
  f.setUserDetached(true);
  f.scroller.scrollTop=85;
  f.triggerScroll();f.stepFrame();
  assert.equal(f.scope.getAttribute("data-claude-scroll-follow"),"detached");
  assert.equal(f.scope.hasAttribute("data-cs-reader-anchor"),false);
  assert.equal(f.core.snapshot().followDetached,false);
  assert.equal(f.scroller.scrollTop,85);
  assert.equal(f.core.snapshot().followTriggered,0);
  // An incompatible layout must be able to fall back to local following.
  spacer.removeAttribute("data-chat-turn-spacer");
  f.scroller.scrollTop=320;f.setUserDetached(false);
  f.core.refresh();f.stepFrame();
  assert.equal(f.core.snapshot().activeChase,true);
  f.core.dispose();
});

test("a new running prompt cannot reveal or decorate an older reply",()=>{
  const f=makeStreamFixture();
  const prompt=f.makeNode("div",{"data-chat-flow-kind":"user"});
  f.scroller.append(prompt);
  f.response.compareDocumentPosition=other=>other===prompt?4:0;
  f.core.refresh();f.stepFrame();
  assert.equal(f.core.snapshot().streaming,true);
  assert.equal(f.core.snapshot().revealsTriggered,0);
  assert.equal(f.response.hasAttribute("data-claude-tail"),false);
  f.core.dispose();
});
