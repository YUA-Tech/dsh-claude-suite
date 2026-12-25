import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

function loadClient(testHook = '', globals = {}) {
  let loaded = null;
  const React = {
    createElement: () => ({}), Fragment: 'f', createContext: v => ({ Provider: 'P', Consumer: 'C', v }),
    useState: v => [typeof v === 'function' ? v() : v, () => {}], useRef: v => ({ current: v }), useMemo: f => f(),
    useCallback: f => f, useEffect() {}, useLayoutEffect() {}, useReducer: (r, i) => [i, () => {}], useContext: c => c.v,
    memo: c => c, forwardRef: c => c, useId: () => 'i', useSyncExternalStore: (s, g) => g(), Component: class {},
    Children: { map: () => [], toArray: () => [] }, isValidElement: () => false,
  };
  const sandbox = vm.createContext({ window: { React, __ModuleLoader__: { load: m => { loaded = m; } } }, console, setTimeout, clearTimeout, queueMicrotask, URL, AbortController, Promise, Map, Set, Symbol, ...globals });
  sandbox.globalThis = sandbox;
  const bundle = readFileSync(new URL(testHook ? '../generated/client.js' : '../../lib/client.js', import.meta.url), 'utf8');
  vm.runInContext(bundle,sandbox);
  if(testHook){
    const make=loaded.factory;
    loaded.factory=(...args)=>{
      const plugin=make(...args);
      const {storage,actions,fontRuntime,theme,studio}=sandbox.window.modules;
      Object.assign(sandbox.window,{sidebarStorage:()=>storage,createSidebarActions:actions.createSidebarActions,getFontRuntime:()=>fontRuntime,inspectCSS:()=>theme,inspector:()=>studio});
      return plugin;
    };
  }
  return { loaded, React, window: sandbox.window };
}

test('client bundle registers the module and exposes apply/inject', () => {
  const { loaded, React } = loadClient();
  assert.equal(loaded.id, 'dsh-claude-suite');
  const mod = loaded.factory(n => (n === 'react' ? React : null));
  assert.equal(typeof mod.apply, 'function');
  assert.ok('inject' in mod);
});

test('sidebar settings and scroll memory stay usable when browser storage access is denied', () => {
  const { loaded, React, window } = loadClient(true);
  loaded.factory(name => name === 'react' ? React : null);
  const storage = window.sidebarStorage();
  const blocked = {
    get localStorage() { throw new DOMException('Storage unavailable', 'SecurityError'); },
    get sessionStorage() { throw new DOMException('Storage unavailable', 'SecurityError'); },
  };
  const values = new Map();
  const accessible = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const env = { get localStorage() { return accessible; }, get sessionStorage() { return accessible; } };
  const key = storage.scrollViewKey('time', 'all', 'hide', false);
  const memory = new Map([[key, { top: 24, anchors: [] }]]);
  assert.doesNotThrow(() => storage.saveSidebarPrefs('tree', ['a'], 'compact', blocked));
  assert.equal(storage.readSidebarPrefs(blocked).view, 'time');
  assert.doesNotThrow(() => storage.saveScrollMemory(memory, blocked));
  assert.equal(storage.readScrollMemory(blocked).size, 0);
  storage.saveSidebarPrefs('tree', ['a'], 'compact', env);
  storage.saveScrollMemory(memory, env);
  assert.equal(storage.readSidebarPrefs(env).view, 'projects');
  assert.equal(storage.readSidebarPrefs(env).order[0], 'a');
  assert.equal(storage.readScrollMemory(env).get(key).top, 24);
});

function loadDeleteActions(fetch, getSessions = () => undefined, globals) {
  const { loaded, React, window } = loadClient(true, globals);
  loaded.factory(name => name === 'react' ? React : null);
  const actions = window.createSidebarActions({
    ctx: {},
    env: { document: { baseURI: 'https://desktop.invalid/' }, __DSH_TRANSPORT__: { fetch } },
    getSessions,
  });
  return actions;
}

test('client keeps the confirmed deletion when optional session bookkeeping throws', async () => {
  const actions = loadDeleteActions(async () => Response.json({ ok: true, alreadyGone: false }), () => ({
    retainInfo() { throw new Error('retain metadata unavailable'); },
    handleSessionRemoved() {},
  }));
  assert.equal((await actions.deleteSession('session-1')).ok, true);
});

test('client times out when the host transport ignores cancellation', { timeout: 1000 }, async () => {
  let respond;
  let removed = false;
  const actions = loadDeleteActions(() => new Promise(resolve => { respond = resolve; }),
    () => ({ handleSessionRemoved() { removed = true; } }),
    { setTimeout: (fn, ms) => setTimeout(fn, ms === 30000 ? 5 : ms) });
  const result = await actions.deleteSession('session-1');
  assert.equal(result.message, 'deleteTimeout');
  respond(Response.json({ ok: true }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(removed, false);
});

test('client gives actionable feedback for missing routes and structured storage failures', async () => {
  const replies = [new Response('not found', { status: 404 }),
    Response.json({ ok: false, reason: 'file-in-use' }, { status: 423 }),
    Response.json({ ok: false, reason: 'file-in-use' }),
    Response.json({ ok: false, reason: 'denied' }, { status: 403 })];
  const calls = [];
  const actions = loadDeleteActions(async (path, init) => {
    calls.push([path, init.method, JSON.parse(init.body)]);
    return replies.shift();
  });
  for (const message of ['deleteUnavailable', 'deleteFileInUse', 'deleteFileInUse', 'deleteDenied']) {
    const result = await actions.deleteSession('session-1');
    assert.equal(result.ok, false);
    assert.equal(result.message, message);
  }
  assert.deepEqual(calls, Array.from({ length: 4 }, () =>
    ['api/claude-suite/session-delete', 'POST', { sessionId: 'session-1' }]));
});

test('client apply loads claude-suite-life without errors and animates settings modal from click origin', () => {
  const observers = [];
  let nowMs = 1000;
  class Style {
    constructor() { this.m = new Map(); }
    setProperty(k, v) { this.m.set(k, String(v)); }
    getPropertyValue(k) { return this.m.get(k) || ''; }
    getPropertyPriority() { return ''; }
    removeProperty(k) { this.m.delete(k); }
  }
  const matchSingle = (el, sel) => {
    sel = sel.trim();
    if (!sel || sel === '*') return true;
    if (sel.includes(':is(')) {
      const m = sel.match(/^(.*):is\(([^)]+)\)(.*)$/);
      if (m) return m[2].split(',').some(p => matchSingle(el, m[1] + p.trim() + m[3]));
    }
    if (sel.includes(' ')) {
      const parts = sel.split(/\s+/).filter(Boolean);
      const last = parts.pop();
      if (!matchSingle(el, last)) return false;
      let cur = el.parentElement;
      const direct = parts[parts.length - 1] === '>';
      if (direct) parts.pop();
      const rest = parts.join(' ');
      if (direct) return Boolean(cur && matchSingle(cur, rest));
      while (cur) { if (matchSingle(cur, rest)) return true; cur = cur.parentElement; }
      return false;
    }
    const tag = sel.match(/^([a-zA-Z0-9_-]+)/);
    if (tag && el.tagName !== tag[1].toUpperCase()) return false;
    for (const c of sel.matchAll(/\.([a-zA-Z0-9_-]+)/g)) if (!el._classes.has(c[1])) return false;
    for (const a of sel.matchAll(/\[([^\]=~*^$|]+)(?:([*^$|]?=)"?([^"\]]*)"?)?\]/g)) {
      if (!el._attrs.has(a[1])) return false;
      if (a[2]) {
        const v = el._attrs.get(a[1]);
        if (a[2] === '=' && v !== a[3]) return false;
        if (a[2] === '*=' && !v.includes(a[3])) return false;
        if (a[2] === '$=' && !v.endsWith(a[3])) return false;
      }
    }
    return true;
  };
  const matchSel = (el, sel) => {
    if (!sel || el.nodeType !== 1) return false;
    const parts = [];
    for (let i = 0, d = 0, s = 0; i <= sel.length; i++) {
      if (sel[i] === '(') d++;
      else if (sel[i] === ')') d--;
      else if (i === sel.length || (sel[i] === ',' && d === 0)) { parts.push(sel.slice(s, i)); s = i + 1; }
    }
    return parts.some(p => matchSingle(el, p));
  };
  const emit = rec => { for (const o of observers) if (o.active) o.q.push(rec); };
  class El {
    constructor(tag = 'DIV') {
      this.nodeType = 1; this.tagName = tag.toUpperCase(); this.parentElement = null; this.parentNode = null;
      this.children = []; this.childNodes = []; this._attrs = new Map(); this._classes = new Set();
      this.dataset = {}; this.style = new Style(); this.isConnected = false; this.hidden = false;
      this._rect = { left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40 };
      this._anims = [];
      this.classList = {
        add: (...xs) => xs.forEach(x => this._classes.add(x)),
        remove: (...xs) => xs.forEach(x => this._classes.delete(x)),
        contains: x => this._classes.has(x),
        toggle: (x, f) => (f === undefined ? !this._classes.has(x) : !!f) ? (this._classes.add(x), true) : (this._classes.delete(x), false),
      };
    }
    get id() { return this.getAttribute('id') || ''; }
    set id(v) { this.setAttribute('id', v); }
    get className() { return [...this._classes].join(' '); }
    set className(v) { this._classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
    get childElementCount() { return this.children.length; }
    get previousElementSibling() { const p = this.parentElement; const i = p ? p.children.indexOf(this) : -1; return i > 0 ? p.children[i - 1] : null; }
    setAttribute(k, v) { this._attrs.set(k, String(v)); if (k === 'class') this.className = v; }
    getAttribute(k) { return this._attrs.has(k) ? this._attrs.get(k) : null; }
    hasAttribute(k) { return this._attrs.has(k); }
    removeAttribute(k) { this._attrs.delete(k); }
    setRect(r) { this._rect = { ...r, right: r.left + r.width, bottom: r.top + r.height }; }
    appendChild(c) { c.parentElement = c.parentNode = this; this.children.push(c); this.childNodes.push(c); if (this.isConnected) c._conn(true); emit({ type: 'childList', target: this, addedNodes: [c], removedNodes: [] }); return c; }
    append(...cs) { cs.forEach(c => { if (typeof c !== 'string') this.appendChild(c); }); }
    remove() { const p = this.parentElement; if (!p) return; p.children = p.children.filter(x => x !== this); p.childNodes = p.childNodes.filter(x => x !== this); this.parentElement = this.parentNode = null; this._conn(false); emit({ type: 'childList', target: p, addedNodes: [], removedNodes: [this] }); }
    _conn(v) { this.isConnected = v; this.children.forEach(c => c._conn(v)); }
    contains(n) { return n === this || this.children.some(c => c.contains(n)); }
    matches(sel) { return matchSel(this, sel); }
    closest(sel) { for (let c = this; c; c = c.parentElement) if (matchSel(c, sel)) return c; return null; }
    querySelectorAll(sel) { const o = []; const w = n => { for (const c of n.children) { if (matchSel(c, sel)) o.push(c); w(c); } }; w(this); return o; }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    getBoundingClientRect() { return { ...this._rect }; }
    getClientRects() { return this._rect.width > 0 && this._rect.height > 0 ? [this._rect] : []; }
    addEventListener() {} removeEventListener() {}
    animate(frames, options) {
      const a = { id: options?.id || '', frames, options, playState: 'running', currentTime: 0, effect: { getComputedTiming: () => ({ progress: 0.5, duration: options?.duration || 300 }) }, cancel() { this.playState = 'idle'; }, finished: new Promise(() => {}) };
      this._anims.push(a); return a;
    }
    cloneNode(deep) { const c = new El(this.tagName); c.className = this.className; c.setRect(this._rect); for (const [k, v] of this._attrs) c._attrs.set(k, v); if (deep) for (const ch of this.children) c.appendChild(ch.cloneNode(true)); return c; }
  }
  const listeners = new Map();
  const fontListeners=new Set();
  const doc = {
    fonts:{addEventListener(t,f){if(t==='loadingdone')fontListeners.add(f)},removeEventListener(t,f){fontListeners.delete(f)}},
    nodeType: 9, visibilityState: 'visible', hidden: false,
    documentElement: new El('HTML'), head: new El('HEAD'), body: new El('BODY'),
    createElement: t => new El(t), createElementNS: (_, t) => new El(t),
    createTreeWalker(root) { const a = []; const w = n => { for (const c of n.children) { a.push(c); w(c); } }; w(root); let i = 0; const tw = { currentNode: root, nextNode: () => (i < a.length ? (tw.currentNode = a[i++]) : null) }; return tw; },
    getElementById: id => doc.body.querySelector(`[id="${id}"]`),
    querySelector: s => doc.body.querySelector(s), querySelectorAll: s => doc.body.querySelectorAll(s),
    addEventListener(t, fn) { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t).add(fn); },
    removeEventListener(t, fn) { listeners.get(t)?.delete(fn); },
  };
  doc.documentElement.isConnected = doc.head.isConnected = doc.body.isConnected = true;
  const root = doc.createElement('div'); root.setAttribute('id', 'root'); doc.body.appendChild(root);
  const cs = new Style(); cs.setProperty('--motion', '1'); cs.setProperty('--claude-motion-dialog-enter', '320ms'); cs.setProperty('--e-out', 'cubic-bezier(.33,1,.68,1)');
  const errors = [];
  const React = {
    createElement: () => ({}), Fragment: 'f', createContext: v => ({ Provider: 'P', Consumer: 'C', v }),
    useState: v => [typeof v === 'function' ? v() : v, () => {}], useRef: v => ({ current: v }), useMemo: f => f(),
    useCallback: f => f, useEffect() {}, useLayoutEffect() {}, useReducer: (r, i) => [i, () => {}], useContext: c => c.v,
    memo: c => c, forwardRef: c => c, useId: () => 'i', useSyncExternalStore: (s, g) => g(), Component: class {},
    Children: { map: () => [], toArray: () => [] }, isValidElement: () => false,
  };
  let loaded = null;
  const win = {
    document: doc, console: { log() {}, warn() {}, error: (...a) => errors.push(a) }, React,
    Element: El, HTMLElement: El, Node: { ELEMENT_NODE: 1 }, innerWidth: 1440, innerHeight: 900,
    performance: { now: () => nowMs }, getComputedStyle: () => cs,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    MutationObserver: class { constructor(cb) { this.cb = cb; this.q = []; this.active = false; observers.push(this); } observe() { this.active = true; } disconnect() { this.active = false; } takeRecords() { return this.q.splice(0); } },
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    requestAnimationFrame: cb => setTimeout(() => cb(nowMs), 0), cancelAnimationFrame: id => clearTimeout(id),
    setTimeout, clearTimeout, setInterval, clearInterval, addEventListener() {}, removeEventListener() {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    visualViewport: { width: 1440, height: 900, addEventListener() {}, removeEventListener() {} },
    __ModuleLoader__: { load: m => { loaded = m; } },
  };
  win.window = win;
  const sandbox = vm.createContext({ ...win, globalThis: win, URL, AbortController, Promise, Map, Set, WeakMap, WeakSet, Symbol, Intl, Date, Math, Object, Array, Number, String, Boolean, RegExp, Error, TypeError, ReferenceError, JSON, queueMicrotask });
  sandbox.globalThis = sandbox; sandbox.window = win;
  vm.runInContext(readFileSync(new URL('../../lib/client.js', import.meta.url), 'utf8'), sandbox);
  const mod = loaded.factory(n => (n === 'react' ? React : null));
  const cleanups = [];
  mod.apply({
    theme: { overrideTokens: () => () => {} }, slots: { inject: () => () => {}, register: () => () => {} },
    layout: { on: () => () => {}, getState: () => ({}) }, uiWorkspace: { getState: () => ({}), subscribe: () => () => {} },
    locale: { get: () => 'zh-CN', subscribe: () => () => {}, register: () => () => {} }, remote: {},
    on: () => () => {}, inject: () => () => {}, effect(fn) { const c = fn(); if (typeof c === 'function') cleanups.push(c); },
  });
  try {
    assert.equal(errors.length, 0);
    assert.ok(fontListeners.size>=2);
    const shifts=()=>win.__CLAUDE_SUITE_ENGINE__.snapshot().spatial.layoutShifts;
    const initial=shifts();
    for(const fn of fontListeners)fn({fontfaces:[{family:'Other'}]});
    assert.equal(shifts(),initial);
    for(const fn of fontListeners)fn({fontfaces:[{family:'Claude Suite Han Serif'},{family:'EB Garamond Variable'}]});
    assert.equal(shifts(),initial+1);
    const btn = doc.createElement('button'); btn.setRect({ left: 20, top: 760, width: 180, height: 32 }); root.appendChild(btn);
    for (const fn of listeners.get('pointerdown') || []) fn({ type: 'pointerdown', target: btn, button: 0 });
    const modal = doc.createElement('div'); modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('data-shortcut-modal', 'settings');
    modal.setRect({ left: 270, top: 100, width: 900, height: 700 }); doc.body.appendChild(modal);
    for (const o of observers) if (o.active && o.q.length) o.cb(o.q.splice(0), o);
    const anim = modal._anims.find(a => a.id === 'claude-surface-enter');
    assert.ok(anim, 'Expected claude-surface-enter animation on settings modal');
    assert.ok(anim.frames[0].transform.includes('translate3d(-610px,326px,0)'));
    assert.equal(anim.frames[anim.frames.length - 1].transform, 'translate3d(0px,0px,0) scale(1,1)');
  } finally {
    for (const c of cleanups.reverse()) try { c(); } catch {}
    assert.equal(fontListeners.size,0);
  }
});

test('Studio import validates numbers, flags, size and version without importing CSE policy',()=>{
  const {loaded,React,window}=loadClient(true);
  loaded.factory(n=>n==='react'?React:null);
  const api=window.inspector();
  const modules={thinking:true,digits:true,composer:true,layout:true,history:true,stream:true,feedback:true};
  const data={version:3,preset:'calm',enabled:true,speed:1.2,intensity:.8,modules};
  assert.deepEqual(JSON.parse(JSON.stringify(api.parse(JSON.stringify({...data,cseMode:'off'})))),{...data,modules:{...modules,home:true,sidebar:true,heat:true,slider:true,surface:true,theme:true}});
  for(const name of ["home","sidebar","heat","slider","surface","theme"]){
    const set=flag=>api.parse(JSON.stringify({...data,modules:{...modules,[name]:flag}}));
    assert.equal(set(false).modules[name],false);assert.throws(()=>set(0));
  }
  assert.ok(api.roll("clock").duration<api.roll("number").duration);
  assert.ok(api.roll("tokens").duration>api.roll("number").duration);
  assert.ok(api.roll("tokens").merge>api.roll("number").merge);
  for(const patch of [{version:2},{enabled:1},{preset:'__proto__'},{intensity:0},{speed:8},{modules:{...modules,layout:'false'}}])
    assert.throws(()=>api.parse(JSON.stringify({...data,...patch})));
  assert.throws(()=>api.parse(' '.repeat(5000)+JSON.stringify(data)));
});


test('DSH module namespaces and partial globals resolve client roots independently', () => {
  const {loaded, React, window} = loadClient(true);
  window.React = {};
  window.ReactDOM = {createPortal() {}};
  const client = {createRoot() {}};
  const plugin = loaded.factory(name => {
    if (name === 'react') return {default:React};
    if (name === 'react-dom/client') return {default:client};
    throw Error('optional module absent');
  });
  assert.equal(typeof plugin.apply,'function');
  assert.equal(window.D.ReactDOMClient,client);
  assert.equal(window.D.ReactDOM,window.ReactDOM);
});

test("changed sessions and concurrent deletes have distinct review messages", async () => {
  for (const [reason, message] of [["session-changed", "deleteChanged"], ["busy", "deleteBusy"]]) {
    const actions = loadDeleteActions(async () => Response.json({ ok: false, reason }));
    assert.equal((await actions.deleteSession("session-1")).message, message);
  }
});

const plain = value => JSON.parse(JSON.stringify(value));

function loadActionsWith({ fetch, ctx = {}, envExtra = {}, getSessions = () => undefined }) {
  const { loaded, React, window } = loadClient(true);
  loaded.factory(name => name === 'react' ? React : null);
  return window.createSidebarActions({
    ctx,
    env: { document: { baseURI: 'https://desktop.invalid/' }, __DSH_TRANSPORT__: { fetch }, ...envExtra },
    getSessions,
  });
}

test('client explains why a session cannot be deleted from here', async () => {
  for (const [detail, message] of [['links', 'deleteUnsupportedLinks'], ['location', 'deleteUnsupportedLocation'],
    ['path', 'deleteUnsupportedPath'], [undefined, 'deleteUnsupported'], ['made-up', 'deleteUnsupported']]) {
    const actions = loadActionsWith({ fetch: async () => Response.json({ ok: false, reason: 'unsupported-artifact', detail }) });
    assert.equal((await actions.deleteSession('s')).message, message);
  }
});

test('a failure after the server closed the session reopens it when it was on screen', async () => {
  const opened = [];
  const ctx = { uiWorkspace: { openSession: id => opened.push(id) }, layout: { selectPanel() {} } };
  const retained = n => () => ({ retainInfo: () => ({ getSnapshot: () => ({ retainedBy: { mainView: n } }) }) });
  for (const [mainView, expected] of [[1, ['s']], [0, []]]) {
    opened.length = 0;
    const actions = loadActionsWith({
      ctx, getSessions: retained(mainView),
      fetch: async () => Response.json({ ok: false, reason: 'writer-held', closed: true }),
    });
    const result = await actions.deleteSession('s');
    assert.equal(result.ok, false);
    assert.equal(result.message, 'deleteInUse');
    assert.deepEqual(plain(result.notes), ['deleteClosedNote']);
    assert.deepEqual(opened, expected);
  }
});

test('a sub-agent failure is named, and a partial deletion stays retryable', async () => {
  const actions = loadActionsWith({ fetch: async () => Response.json({ ok: false, reason: 'session-running', child: 'kid' }) });
  const result = await actions.deleteSession('s');
  assert.equal(result.message, 'deleteRunning');
  assert.deepEqual(plain(result.notes), ['deleteChild']);
  const partial = loadActionsWith({ fetch: async () => Response.json({ ok: false, reason: 'partial', removed: 1, remaining: 2 }) });
  assert.equal((await partial.deleteSession('s')).message, 'deletePartial');
});

test('a confirmed deletion tells the usage ledger and reports leftover files', async () => {
  const events = [];
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init.detail; } }
  const actions = loadActionsWith({
    fetch: async () => Response.json({ ok: true, alreadyGone: false, leftover: 2, children: 1, removedChildIds: ['child'] }),
    envExtra: { CustomEvent, dispatchEvent: event => events.push([event.type, event.detail]) },
  });
  const result = await actions.deleteSession('s');
  assert.equal(result.ok, true);
  assert.equal(result.leftover, 2);
  assert.deepEqual(plain(events), [['claude-suite:session-removed', { id: 'child' }], ['claude-suite:session-removed', { id: 's' }]]);
});

test('a partial cascade forgets only descendants the server already removed', async () => {
  const events = [];
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init.detail; } }
  const actions = loadActionsWith({
    fetch: async () => Response.json({ ok: false, reason: 'writer-held', removedChildIds: ['done'] }),
    envExtra: { CustomEvent, dispatchEvent: event => events.push(event.detail.id) },
  });
  assert.equal((await actions.deleteSession('parent')).ok, false);
  assert.deepEqual(events, ['done']);
});

test('batch delete runs the single-session path and remembers why one failed', async () => {
  const replies = [{ ok: true }, { ok: false, reason: 'session-running' }];
  const actions = loadActionsWith({ fetch: async () => Response.json(replies.shift()) });
  assert.equal(await actions.applyBatch('delete', 'a'), true);
  assert.equal(await actions.applyBatch('delete', 'b'), false);
  assert.equal(actions.takeDeleteFailure(), 'deleteRunning');
  assert.equal(actions.takeDeleteFailure(), null);
});

test("capability probe is read-only and distinguishes archive-only from transport failure", async () => {
  for (const [payload, expected] of [[true,"enabled"],[false,"archive-only"],[null,"unavailable"]]) {
    const actions = loadDeleteActions(async (route, init) => {
      assert.equal(route,"api/claude-suite/session-delete");
      assert.deepEqual(JSON.parse(init.body),{operation:"capabilities"});
      if (payload === null) throw Error("offline");
      return Response.json({permanentDelete:payload});
    });
    assert.equal(await actions.probeDeletion(),expected);
  }
});

test("archive-only mode blocks both deletion flows without automatically archiving", async () => {
  const {default: initActions} = await import("../../src/sidebar/actions.js");
  const {default: initCommon} = await import("../../src/engine/common.js");
  const calls = [];
  const actions = initActions(initCommon(),new Map()).createSidebarActions({
    ctx:{uiWorkspace:{archiveSession:id=>calls.push(id)}},
    env:{document:{},fetch:()=>assert.fail("unexpected request")},
    noticeSource:{set:assert.fail},
    deleteSource:{getSnapshot:()=>null,set:assert.fail},
    deletionStatus:{getSnapshot:()=>"archive-only"},
  });
  actions.requestDelete("test","test");
  assert.equal((await actions.deleteSession("test")).ok,false);
  assert.equal(await actions.applyBatch("delete","test"),false);
  assert.deepEqual(calls,[]);
  await actions.archiveSession("test");
  assert.deepEqual(calls,["test"]);
});

test("built sidebar renders both layouts with the same filtered host rows",()=>{
 const {loaded,React,window}=loadClient(true);
 loaded.factory(name=>name==="react"?React:null);
 const select=value=>fn=>fn(value);
 const source={getSnapshot:()=>null};
 React.createElement=(type,props,...children)=>({type,props,children});
 const {CodexSidebar}=window.modules.components.createSidebarComponents(React,{
 env:{document:{documentElement:{getAttribute:()=>null}}},icons:{},workspaceRequest:source,deleteSource:source
 });
 for(const collapsed of [true,false]){
 const nav=CodexSidebar({collapsed,renderSlot:()=>null,t:k=>k,actions:{deletionStatus:source,contextMenuSource:()=>null,shortcutService:()=>null,canAddWorkspace:()=>false,canBatchArchive:()=>false},useSessions:select({phase:"ready",ids:["s","b"],byId:{s:{title:"Visible row"},b:{title:"Hidden row",origin:"subagent"}}}),useWorkspaces:select({items:[],pinnedSessionIds:[],archivedSessionIds:[]}),usePanels:select([]),usePanelInfo:select({}),useListNotice:select(null),useSidebarStatus:select(new Map()),useRowHover:select(false),useLegacyMenu:select(false),useWorkspaceDirectory:select(false)});
 assert.equal(nav.props["data-codex-sidebar"],collapsed?"rail":"expanded");
 const text=JSON.stringify(nav);
 assert.equal(text.includes("Visible row"),!collapsed);
 assert.ok(!text.includes("Hidden row"));
 }
});
