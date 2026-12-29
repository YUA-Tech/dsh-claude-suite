import test from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import initResources from '../../src/engine/resources.js';
import initContracts from '../../src/engine/contracts.js';
import initCommon from '../../src/engine/common.js';
import initLedger from '../../src/usage/ledger.js';
import {withWorkspaceMenu} from '../../src/sidebar/sidebar.js';
import {installSessionDelete} from '../../lib/server/session-delete.js';

test('unresolved persisted session leaves idle writer attached',async()=>{
  let route,closed=0;
  const id='idle',effect=Symbol.for('cordis.effect'),scope={},session={};
  const close=()=>{closed++};
  close[effect]={label:'agentLoop.lifecycle(idle)'};
  const agent={id,phase:{kind:'idle'},session,scope:{rawDispose:{[effect]:scope}},
    loopCtx:{fiber:{_disposables:[{[effect]:{label:'agentLoop.scope(idle)',children:[scope]}}]}}};
  installSessionDelete({
    connection:{fetch:{register:o=>{route=o.fetch}}},
    sessions:new Map([[id,session]]),agents:new Map([[id,agent]]),
    sessionPersistence:{config:{root:tmpdir()},stat:async()=>({header:{id},sizeBytes:42}),open:assert.fail},
    waterfall:async()=>[],get:()=>({ctx:{fiber:{_disposables:[close]}}}),logger:{warn(){}}
  });
  const res=await route(new Request('http://localhost/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sessionId:id})}));
  assert.equal(closed,0);
  assert.equal((await res.json()).reason,'unsupported-artifact');
});
test('once and abort both release scope records',()=>{
  const scope=initResources().createResourceCore().scope(), target=new EventTarget();
  let count=0;
  for(let i=0;i<100;i++){
    const c=new AbortController();
    scope.listen(target,'x',()=>count++,{once:true,signal:c.signal});
    if(i%2)target.dispatchEvent(new Event('x'));
    c.abort();
    scope.listen(target,'x',assert.fail,{signal:c.signal});
    assert.equal(scope.size,0);
  }
  assert.equal(count,50);scope.dispose();
});
test('aborted menu resolves without waiting for host and disposes only once',async()=>{
  const c=new AbortController();let disposed=0,finish;
  const service={resolve:()=>({ready:new Promise(r=>finish=r),dispose:()=>disposed++})};
  const action=withWorkspaceMenu(service,{},c.signal,assert.fail);
  c.abort();assert.equal(await action,null);finish();await Promise.resolve();
  assert.equal(await withWorkspaceMenu(service,{},c.signal,assert.fail),null);
  assert.equal(disposed,1);
});
test('ready and rejected menus release once',async()=>{
  let disposed=0;
  const run=ready=>withWorkspaceMenu({resolve:()=>({ready,dispose:()=>disposed++})},{},new AbortController().signal,()=>7);
  assert.equal(await run(Promise.resolve()),7);
  await assert.rejects(run(Promise.reject(Error('host'))),/host/);
  assert.equal(disposed,2);
});
test('clipboard getter denial and focus errors preserve fallback result',async()=>{
  let removed=0;
  const doc={body:{appendChild(){}},activeElement:{isConnected:true,focus(){throw Error()}},
    createElement:()=>({style:{},select(){},setAttribute(){},remove(){removed++}}),execCommand:()=>true};
  assert.equal(await initCommon().copyText('abc',doc,{get clipboard(){throw Error()}}),true);
  assert.equal(removed,1);
});
test('unsafe daily totals never corrupt the session baseline',()=>{
  const {createTokenLedger}=initLedger(initCommon());
  const ledger=createTokenLedger({getItem:()=>null,key(){},length:0});
  assert.equal(ledger.record('a',Number.MAX_SAFE_INTEGER),true);
  assert.equal(ledger.record('b',1),false);
  assert.equal(ledger.load().sessions.b,undefined);
});
test('ordinary token deltas and journal replay remain exact',()=>{
  const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),key:i=>[...map.keys()][i],get length(){return map.size}};
  const {createTokenLedger}=initLedger(initCommon());
  const ledger=createTokenLedger(storage);
  ledger.record('a',12);ledger.record('b',5);ledger.record('a',20);ledger.save();
  ledger.record('a',22);ledger.save();
  const day=Object.values(createTokenLedger(storage).load().days)[0];
  assert.deepEqual([day.tok,day.s.a,day.s.b],[27,22,5]);
});

// --- host anchor contracts ---------------------------------------------------

function contractEnv(initial = {}) {
  const nodes = new Map(Object.entries(initial));
  const observers = [];
  const timers = [];
  const doc = { querySelector: (selector) => nodes.get(selector) ?? null };
  const env = {
    document: doc,
    MutationObserver: class {
      constructor(callback) {
        this.callback = callback;
        this.active = false;
        observers.push(this);
      }
      observe() {
        this.active = true;
      }
      disconnect() {
        this.active = false;
      }
    },
    setTimeout: (fn, ms) => {
      const timer = { fn, ms, cancelled: false };
      timers.push(timer);
      return timer;
    },
    clearTimeout: (timer) => {
      if (timer) timer.cancelled = true;
    },
    console: { warn() {} },
  };
  return {
    env,
    nodes,
    observers,
    timers,
    fire: () => {
      for (const observer of observers) if (observer.active) observer.callback([]);
    },
    deadline: () => {
      for (const timer of timers) if (!timer.cancelled) timer.fn();
    },
    live: () => observers.filter((observer) => observer.active).length,
  };
}

const SLOT = { id: "slot", selector: ".slot" };

test('a missing anchor degrades the feature and releases the watcher', () => {
  const { createContractCore } = initContracts();
  const h = contractEnv();
  const contracts = createContractCore({ env: h.env, timeoutMs: 50 });
  contracts.declare('feature', { label: '特性', anchors: [SLOT] });
  let missing = null;
  contracts.require('feature', { onMissing: (ids) => (missing = ids) });
  assert.equal(contracts.status()[0].state, 'pending');
  assert.equal(h.live(), 1);
  h.deadline();
  assert.deepEqual(missing, ['slot']);
  assert.equal(contracts.status()[0].state, 'degraded');
  assert.equal(contracts.status()[0].reason, 'anchor-missing');
  assert.deepEqual(contracts.status()[0].missing, ['slot']);
  assert.equal(h.live(), 0, 'a degraded feature must not keep observing the host');
  assert.equal(contracts.watching(), 0);
});

test('an anchor that arrives before the deadline turns the feature on', () => {
  const { createContractCore } = initContracts();
  const h = contractEnv();
  const contracts = createContractCore({ env: h.env, timeoutMs: 50 });
  contracts.declare('feature', { anchors: [SLOT, { id: 'extra', selector: '.extra', required: false }] });
  let ready = null;
  contracts.require('feature', { onReady: (found) => (ready = found) });
  assert.equal(ready, null);
  h.nodes.set('.slot', { tag: 'div' });
  h.fire();
  assert.equal(contracts.status()[0].state, 'ok');
  assert.equal(ready.slot, h.nodes.get('.slot'));
  assert.deepEqual(contracts.status()[0].missing, []);
  assert.equal(h.live(), 0);
});

test('an optional anchor never degrades a feature', () => {
  const { createContractCore } = initContracts();
  const h = contractEnv({ '.slot': { tag: 'div' } });
  const contracts = createContractCore({ env: h.env, timeoutMs: 50 });
  contracts.declare('feature', {
    anchors: [SLOT, { id: 'extra', selector: '.extra', required: false }],
  });
  contracts.require('feature');
  assert.equal(contracts.status()[0].state, 'ok');
  assert.equal(h.live(), 0);
});

test('a throwing feature degrades alone and reports once', () => {
  const { createContractCore } = initContracts();
  const h = contractEnv();
  let warned = 0;
  h.env.console = { warn: () => warned++ };
  const contracts = createContractCore({ env: h.env });
  contracts.declare('broken', { anchors: [] });
  contracts.declare('healthy', { anchors: [] });
  assert.equal(
    contracts.guard('broken', () => {
      throw new Error('boom');
    }, 'fallback'),
    'fallback',
  );
  contracts.guard('broken', () => {
    throw new Error('boom again');
  });
  assert.equal(contracts.guard('healthy', () => 'ok'), 'ok');
  const status = contracts.status();
  assert.equal(status.find((entry) => entry.name === 'broken').state, 'degraded');
  assert.match(status.find((entry) => entry.name === 'broken').reason, /^error:boom/);
  assert.equal(status.find((entry) => entry.name === 'healthy').state, 'ok');
  assert.equal(warned, 1, 'a degraded feature reports once, never on every attempt');
});

test('every transition reaches subscribers and releaseAll stops the watchers', () => {
  const { createContractCore } = initContracts();
  const h = contractEnv();
  const contracts = createContractCore({ env: h.env, timeoutMs: 50 });
  contracts.declare('feature', { anchors: [SLOT] });
  const seen = [];
  const off = contracts.subscribe((snapshot) => seen.push(snapshot[0].state));
  contracts.require('feature');
  contracts.releaseAll();
  h.deadline();
  assert.deepEqual(seen, ['pending']);
  assert.equal(h.live(), 0);
  off();
  contracts.unavailable('feature', 'host-service');
  assert.deepEqual(seen, ['pending']);
});

test('forgetting a session removes its tokens, survives other tabs\' journals and blocks resurrection',()=>{
  const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k),key:i=>[...map.keys()][i],get length(){return map.size}};
  const {createTokenLedger}=initLedger(initCommon());
  const tab=createTokenLedger(storage),other=createTokenLedger(storage);
  tab.record('a',30);tab.record('b',5);tab.save();
  other.record('a',50);other.save();                       // another tab still counts the old session
  assert.equal(tab.forget('a'),true);
  let day=Object.values(tab.load().days)[0];
  assert.deepEqual([day.tok,day.s.a,day.s.b],[5,undefined,5]);
  assert.equal(tab.load().sessions.a,undefined);
  assert.equal(tab.record('a',60),false);                  // a late stream update cannot bring it back
  other.refresh();                                         // what its storage-event handler does
  assert.equal(other.record('a',70),false,'other tab honors the tombstone after a refresh');
  day=Object.values(createTokenLedger(storage).load().days)[0];
  assert.deepEqual([day.tok,day.s.a],[5,undefined]);
  assert.equal(tab.isStorageKey('claudeSuiteTokenLedger:forgotten:v1'),true);
  assert.equal(tab.forget(''),false);
});

test("on-demand inspection distinguishes absent anchors and selector failures", async () => {
  const {inspectHostAnchors} = await import("../../src/engine/hostAnchors.js");
  const groups = inspectHostAnchors({querySelector(selector) {
    if (selector === "[data-chat-running]") throw Error("unsupported");
    return selector === "[data-composer-input]" ? {} : null;
  }});
  const rows = new Map(groups.flatMap(group => group.rows.map(row => [row.selector, row.state])));
  assert.equal(rows.size, groups.reduce((count, group) => count + group.rows.length, 0));
  // The panel advertises "59 key anchors"; a dead selector added here would
  // inflate that number without ever matching, so pin both directions.
  assert.equal(rows.size, 59);
  assert.equal(rows.has("[data-windows-menu]"), false);
  for (const selector of ["[data-permission-prompt]", "[data-sidebar-toggle]", "[data-global-panel]", '[class*="_headerUtilities"]', '[data-chat-flow-kind="assistant-step"]', "[data-chat-node-key]", "[data-chat-flow]", "[data-chat-turn-spacer]", "[data-chat-following-tail]", "[data-connector-page]", "[data-approval-key]"])
    assert.equal(rows.get(selector), "–");
  assert.equal(rows.get("[data-chat-running]"), "!");
  assert.equal(rows.get("[data-composer-input]"), "✓");
  assert.equal(rows.get("[data-step-process]"), "–");
});
