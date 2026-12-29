import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { expandCss } from '../../tools/build/cssCodec.mjs';

const bundlePath = new URL('../../lib/client.js', import.meta.url);

import initNumbers from '../../src/usage/numbers.js';
import initResources from '../../src/engine/resources.js';
import initThinking from '../../src/features/thinking.js';
function loadRoll(){return initNumbers(null,{}).createUsageNumberRoll}


// 最小 DOM 替身：只实现数字滚轮真实用到的能力
function makeDoc(animations) {
  const doc = {
    createElement(tag) { return makeNode(tag, doc, animations); },
  };
  return doc;
}

function makeNode(tag, doc, animations) {
  const node = {
    tagName: String(tag).toUpperCase(),
    className: '',
    children: [],
    attrs: new Map(),
    style: {},
    isConnected: true,
    ownerDocument: doc,
    _text: '',
    _w: 40,
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      contains(c) { return this._s.has(c); },
    },
    setAttribute(k, v) { this.attrs.set(k, String(v)); },
    removeAttribute(k) { this.attrs.delete(k); },
    remove() { this.isConnected=false; },
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
    append(...kids) { for (const kid of kids) node.children.push(kid); },
    appendChild(kid) { node.children.push(kid); return kid; },
    replaceChildren(...kids) { node.children = []; node.append(...kids); },
    getBoundingClientRect() { return { left: 0, top: 0, width: node._w, height: 16 }; },
    animate(frames, options) {
      const animation = {
        frames, options, id: options && options.id, cancelled: false,
        effect: { getComputedTiming: () => ({ progress: 0.2 }) },
        cancel() { this.cancelled = true; },
      };
      animation.finished = new Promise(resolve => { animation._resolve = resolve; });
      animations.push(animation);
      return animation;
    },
  };
  Object.defineProperty(node, 'textContent', {
    get() { return node.children.length ? node.children.map(c => c.textContent).join('') : node._text; },
    set(value) { node._text = String(value); node.children = []; },
  });
  return node;
}

function collect(node, cls, out = []) {
  for (const child of node.children) {
    if (child.className === cls) out.push(child);
    collect(child, cls, out);
  }
  return out;
}

function setup() {
  const animations = [];
  const doc = makeDoc(animations);
  const element = makeNode('span', doc, animations);
  const motion = {
    allowDecoration: () => true,
    animate(el, frames, options) { return el.animate(frames, options); },
  };
  const roll = loadRoll()(motion, () => 1);
  return { roll, element, animations };
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const tracks = element => collect(element, 'csb-usage-digits');
const digits = element => collect(element, 'csb-usage-digit');
const seps = element => collect(element, 'csb-usage-sep');

test('digit reel only animates the changed digit and keeps separators stable', () => {
  const { roll, element, animations } = setup();
  roll.update(element, 1234, '1,234', 0, true);
  assert.equal(animations.length, 0, 'first paint must not roll');
  assert.equal(element.textContent, '1,234');

  roll.update(element, 1235, '1,235', 0, true);
  assert.equal(animations.length, 1, 'only the changed digit animates');
  assert.equal(digits(element).length, 4);
  assert.equal(tracks(element).length, 1);
  assert.deepEqual(seps(element).map(s => s.textContent), [',']);
  const track = tracks(element)[0];
  assert.deepEqual(track.children.map(k => k.textContent), ['4', '5'], 'rising: outgoing first, incoming second');
  assert.equal(track.children[0].getAttribute('aria-hidden'), 'true', 'outgoing digit is hidden from assistive tech');
  assert.equal(track.children[1].getAttribute('aria-hidden'), null);
  assert.equal(JSON.stringify(animations[0].frames), JSON.stringify([{ transform: 'translateY(0)' }, { transform: 'translateY(-50%)' }]));
});

test('digit reel rolls downward when the value decreases', async () => {
  const { roll, element, animations } = setup();
  roll.update(element, 1234, '1,234', 0, true);
  roll.update(element, 1235, '1,235', 0, true);
  for (const animation of animations) animation._resolve();
  await wait(120);
  roll.update(element, 1234, '1,234', 0, true);
  const track = tracks(element)[0];
  assert.deepEqual(track.children.map(k => k.textContent), ['4', '5'], 'falling: incoming first, outgoing second');
  assert.equal(track.children[1].getAttribute('aria-hidden'), 'true');
  assert.equal(JSON.stringify(animations[animations.length - 1].frames),
    JSON.stringify([{ transform: 'translateY(-50%)' }, { transform: 'translateY(0)' }]));
});

test('digit reel scales from the previous visual width when the digit count changes', async () => {
  const { roll, element, animations } = setup();
  roll.update(element, 999, '999', 0, true);
  element._w = 30;
  roll.update(element, 1000, '1,000', 0, true);
  const width = animations.find(a => a.id === 'claude-usage-number');
  assert.ok(width, 'expected a transform transition');
  assert.deepEqual(width.frames, [{transform:'scaleX(0.75)'},{transform:'none'}]);
  assert.equal(digits(element).length, 4);
  assert.deepEqual(seps(element).map(s => s.textContent), [',']);
});

test('digit reel simplifies large changes and throttles high frequency updates', () => {
  const { roll, element, animations } = setup();
  roll.update(element, 1111111, '1,111,111', 0, true);
  assert.equal(animations.length, 0);
  roll.update(element, 9999999, '9,999,999', 0, true);
  assert.equal(animations.length, 0, 'seven changed digits must be simplified');
  assert.equal(element.textContent, '9,999,999');

  roll.update(element, 9999998, '9,999,998', 0, true);
  const afterFirst = animations.length;
  assert.equal(afterFirst, 1);
  roll.update(element, 9999997, '9,999,997', 0, true);
  assert.equal(animations.length, afterFirst, 'a second roll inside the throttle window is merged');
  assert.equal(element.textContent, '9,999,997');
});

test('digit reel settles to the real value and exposes it to assistive tech', async () => {
  const { roll, element, animations } = setup();
  roll.update(element, 12, '12', 0, true);
  roll.update(element, 13, '13', 0, true);
  assert.equal(element.classList.contains('is-rolling'), true);
  for (const animation of animations) animation._resolve();
  await wait(20);
  assert.equal(element.textContent, '13');
  assert.equal(element.children.length, 0);
  assert.equal(element.classList.contains('is-rolling'), false);
});

test('a detached or hidden digit reel never rolls, and an in-flight roll is cancelled', () => {
  // Detached before the update: nothing animates, but the real value still lands.
  {
    const { roll, element, animations } = setup();
    element.isConnected = false;
    roll.update(element, 1, '1', 0, true);
    roll.update(element, 2, '2', 0, true);
    assert.equal(animations.length, 0, 'a detached element must not start a roll');
    assert.equal(element.textContent, '2', 'but the real value is still written');
  }
  // Detached or hidden mid-transition: what is in flight is cancelled and the
  // value on screen is the real one.
  for (const visible of [true, false]) {
    const { roll, element, animations } = setup();
    roll.update(element, 9, '9', 0, true);
    roll.update(element, 8, '8', 0, true);
    element.isConnected = !visible;
    roll.update(element, 8, '8', 0, visible);
    assert.ok(animations.length && animations.every(a => a.cancelled), `the roll was not cancelled (visible=${visible})`);
    assert.equal(element.textContent, '8');
    assert.equal(element.children.length, 0, 'the track is torn down');
    roll.stop();
  }
});

test('home entrance keeps its four kinds inside the documented duration windows', () => {
  const css = expandCss(readFileSync(bundlePath, 'utf8'));
  // The contract is the numbers and their order, not the spelling of the rules: a
  // cold start stays inside the entrance budget, and every later entrance is
  // shorter than the one before it. Retuning a scale must not fail this test.
  const scales = new Map();
  for (const m of css.matchAll(/\[data-claude-cascade~=([a-z]+)\]\{--cascade-t:calc\(var\(--motion,1\) \* ([\d.]+)\)\}/g)) {
    scales.set(m[1], Number(m[2]));
  }
  for (const kind of ['first', 'return', 'fast']) {
    const scale = scales.get(kind);
    assert.ok(scale !== undefined, `cascade kind ${kind} is gone`);
    assert.ok(scale > 0 && scale <= 1, `${kind} runs at ${scale}, which is outside (0, 1]`);
  }
  const budget = css.match(/boot:(\d+),first:(\d+),return:(\d+),fast:(\d+)/);
  assert.ok(budget, 'the entrance budget table is gone');
  const [, boot, first, ret, fast] = budget.map(Number);
  assert.ok(boot >= 1810 && boot <= 1900, `a cold start of ${boot}ms is longer than the entrance budget`);
  assert.ok(fast < ret && ret < first && first < boot, 'each later entrance must be shorter than the one before it');
  const chip = css.match(/animation:claude-cascade-chip calc\((\d+)ms \* var\(--cascade-t,1\)/);
  assert.ok(chip, 'the chip entrance animation is gone');
  assert.ok(Number(chip[1]) <= 600, `a chip entrance of ${chip[1]}ms is longer than the budget`);
  assert.ok(!css.includes('--cs-auto-rate'), 'the adaptive rate must stay out of the cascade');
  assert.ok(css.includes('leftHomeAt'), 'fast round-trip detection is gone');
});

test('streaming tail mask stays a valid rule and never covers code, tables or controls', () => {
  const css = expandCss(readFileSync(bundlePath, 'utf8'));
  assert.ok(!/,@media/.test(css), 'a selector list must never contain @media');
  assert.ok(css.includes(':root:not([data-claude-cse-motion-policy=off]):not([data-claude-cse-motion-policy=quiet]) [data-streaming][data-cs-tail-mask]>:last-child'));
  assert.ok(!css.includes(':not(:has(a,button,input,select,textarea,summary,details,'));
  assert.ok(css.includes('@media(prefers-reduced-motion:reduce)'));
});

test('digit reel styles clip each digit cell without breaking baseline alignment', () => {
  const css = expandCss(readFileSync(bundlePath, 'utf8'));
  assert.ok(css.includes('.csb-usage-digit{position:relative;display:inline-block;block-size:1em;line-height:1em;text-align:center;clip-path:inset(0)}'));
  assert.ok(css.includes('.csb-usage-digits>span{display:block;block-size:1em;line-height:1em;text-align:center}'));
  assert.ok(!css.includes('.csb-usage-reel{display:grid'), 'legacy whole-string reel must be gone');
});

// ---- 思考指示器：媒体监听必须按 Media Registry 的签名注册 ----

function loadThinking(){return initThinking({}, { MUTATION_CHILD: 1, MUTATION_ATTR: 2 }, {})}

function makeThinking() {
  const rafCalls = [];
  const animations = [];
  const doc = { visibilityState: 'visible' };
  doc.createElement = tag => makeNode(tag, doc, animations);
  doc.createElementNS = (ns, tag) => makeNode(tag, doc, animations);
  doc.querySelector = () => null;
  doc.addEventListener = () => {};
  doc.removeEventListener = () => {};
  const root = makeNode('html', doc, animations);
  doc.documentElement = root;
  const host = makeNode('div', doc, animations);
  host.setAttribute('data-claude-tail', 'live');
  doc.querySelectorAll = () => [host];
  const env = {
    document: doc,
    performance: { now: () => 0 },
    requestAnimationFrame: cb => { rafCalls.push(cb); return rafCalls.length; },
    cancelAnimationFrame: () => {},
  };
  const observers = [];
  env.MutationObserver = class {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe() {}
    disconnect() {}
    emit(records) { this.callback(records); }
  };
  const media = {
    calls: [],
    unsubscribed: 0,
    matches: () => false,
    subscribe(query, callback) {
      this.calls.push([query, callback]);
      return () => { this.unsubscribed++; };
    },
  };
  return { factory: loadThinking(), env, media, root, host, rafCalls, observers };
}

test('thinking indicator subscribes to the media registry with (query, callback)', () => {
  const { factory, env, media, root, rafCalls } = makeThinking();
  const dispose = factory({ env, cse: null, domBus: null, media });

  assert.equal(rafCalls.length, 1, 'mounting a live tail must schedule exactly one frame');
  assert.equal(media.calls.length, 1, 'exactly one media subscription');
  const [query, callback] = media.calls[0];
  assert.equal(typeof query, 'string', 'the first argument must be a media query, never the callback');
  assert.match(query, /prefers-reduced-motion/);
  assert.equal(typeof callback, 'function', 'the second argument must be the callback');

  // 闸门关闭 → 循环必须停下
  root.setAttribute('data-claude-cse-motion-policy', 'quiet');
  rafCalls[0](0);
  assert.equal(rafCalls.length, 1, 'the loop must stop while the gate is closed');

  // 媒体变化 → 必须能把它唤醒（单参数写法在这里一个监听都拿不到）
  callback();
  assert.equal(rafCalls.length, 2, 'a media change must wake the indicator');

  dispose();
  assert.equal(media.unsubscribed, 1, 'the subscription must be released on dispose');
});

test('thinking indicator falls back to native matchMedia when no registry is given', () => {
  const { factory, env, root, rafCalls } = makeThinking();
  const listeners = [];
  env.matchMedia = query => ({
    matches: false,
    addEventListener: (type, fn) => { listeners.push([query, type, fn]); },
    removeEventListener: () => {},
  });
  const dispose = factory({ env, cse: null, domBus: null, media: null });

  assert.equal(listeners.length, 1, 'the native fallback must register one change listener');
  assert.match(listeners[0][0], /prefers-reduced-motion/);
  assert.equal(listeners[0][1], 'change');

  root.setAttribute('data-claude-cse-motion-policy', 'quiet');
  rafCalls[0](0);
  assert.equal(rafCalls.length, 1, 'the loop must stop while the gate is closed');
  listeners[0][2]();
  assert.equal(rafCalls.length, 2, 'the native listener must wake the indicator too');

  dispose();
});

test('thinking indicator stops the frame loop once it has settled into the hub pose', () => {
  const { factory, env, host, rafCalls, observers } = makeThinking();
  const dispose = factory({ env, cse: null, domBus: null, media: null });
  assert.equal(rafCalls.length, 1, 'a live tail must schedule frames');

  host.setAttribute('data-claude-tail', 'settling');
  observers[0].emit([{ type: 'attributes', attributeName: 'data-claude-tail', target: host }]);

  // 逐帧推进：dt 固定 0.1s，180ms 的收敛过渡两帧即可走完
  let stopped = false;
  for (let i = 0; i < 12 && !stopped; i++) {
    const before = rafCalls.length;
    if (!before) { stopped = true; break; }
    rafCalls[before - 1](1000 + (i + 1) * 100);
    if (rafCalls.length === before) stopped = true;
  }
  assert.ok(stopped, 'the loop must stop by itself once the indicator has settled');

  // 收敛后的位姿必须落在 hub 上，且元素仍然保留（由宿主决定何时移除）
  const span = host.children[0];
  assert.ok(span, 'the settled indicator must stay in the DOM until the host removes it');
  const dots = span.children[0].children;
  assert.equal(dots.length, 4);
  for (const dot of dots.slice(0, 3)) {
    assert.equal(dot.getAttribute('transform'), 'matrix(4.10 0 0 4.10 24.00 24.00)');
    assert.equal(dot.getAttribute('rx'), '1');
  }
  assert.equal(dots[3].getAttribute('transform'), 'matrix(0.00 0 0 0.00 24.00 24.00)');

  // 重复的 settling 信号不得重跑过渡
  const settledFrames = rafCalls.length;
  host.setAttribute('data-claude-tail', 'settling');
  observers[0].emit([{ type: 'attributes', attributeName: 'data-claude-tail', target: host }]);
  assert.equal(rafCalls.length, settledFrames, 'a repeated settling signal must not restart the transition');

  // 回到 live 必须能重新开始
  host.setAttribute('data-claude-tail', 'live');
  observers[0].emit([{ type: 'attributes', attributeName: 'data-claude-tail', target: host }]);
  assert.equal(rafCalls.length, settledFrames + 1, 'a new live tail must restart the loop');

  dispose();
});

test('thinking scope releases subscriptions and the pending frame on repeated module or engine shutdown',()=>{
  const {factory,env,host,media}=makeThinking();
  const resources=initResources().createResourceCore();
  let hooks=0,frames=new Map(),serial=0,listenerCount=0;
  const bus={subscribe(){hooks++;return()=>hooks--}};
  env.document.addEventListener=()=>listenerCount++;
  env.document.removeEventListener=()=>listenerCount--;
  const cse={resources,schedule(fn){frames.set(++serial,fn);return serial},cancel(id){frames.delete(id)}};
  for(let i=0;i<12;i++){
    resources.start();
    const off=factory({env,cse,media,domBus:bus});
    assert.equal(hooks,1);assert.equal(frames.size,1);
    const late=[...frames.values()][0];
    if(i%2)resources.stop();
    off();off();late(200);
    assert.equal(hooks,0);assert.equal(frames.size,0);
    assert.equal(resources.snapshot().scopes,0);
    assert.equal(listenerCount,0);
    assert.equal(host.children.filter(n=>n.isConnected).length,0);
    assert.equal(media.unsubscribed,i+1);
  }
});

for(const hz of [60,90,120,144,165,200,240])test('thinking deadlines on simulated '+hz+' Hz keep phase and avoid per-refresh scheduling',()=>{
  const {factory,env,host}=makeThinking();
  let t=0,timer,frame,draws=0,calls=0;
  env.performance.now=()=>t;
  env.setTimeout=(fn,ms)=>{timer={fn,at:t+ms};return 1};
  env.clearTimeout=()=>timer=null;
  const cse={schedule(fn){frame=fn;return 1},cancel(){frame=null}};
  const stop=factory({env,cse});
  const dots=host.children[0].children[0].children;
  let lastDraw=-1;
  for(const dot of dots)dot.setAttribute=k=>{if(k==='transform'&&lastDraw!==t){lastDraw=t;draws++}};
  for(let i=0;i<=hz*10;i++){
    const next=i*1000/hz;
    if(timer&&timer.at<=next){t=timer.at;const {fn}=timer;timer=null;fn()}
    t=next;
    if(frame){const fn=frame;frame=null;calls++;fn(t)}
  }
  // writePose hops vertically with a brief shared rest at the bottom of each cycle,
  // so the write-cache skips idle rest frames while still ticking at 30 Hz.
  assert.ok(draws>=240&&draws<=301,JSON.stringify({hz,draws,calls}));
  assert.ok(calls<hz*8,JSON.stringify({hz,draws,calls}));
  stop();assert.ok(!frame&&!timer);
});

test('closed motion gate and disabled spark do not revive a detached tail',()=>{
  const {factory,env,host,root,media,rafCalls}=makeThinking();
  let pref;
  const off=factory({env,media,prefsStore:{subscribe(f){pref=f;return()=>pref=null}}});
  root.setAttribute('data-claude-reply-spark','off');pref();
  assert.equal(host.children.filter(n=>n.isConnected).length,0);
  root.removeAttribute('data-claude-reply-spark');pref();
  assert.equal(host.children.filter(n=>n.isConnected).length,1);
  host.isConnected=false;pref();
  const count=rafCalls.length;media.calls[0][1]();
  assert.equal(rafCalls.length,count);off();assert.equal(pref,null);
});

test('reel keeps the newest target between CSE measure and mutate and cancels queued work on stop',()=>{
  const jobs=new Map(),animations=[];
  let seq=0;
  const doc=makeDoc(animations),el=makeNode('span',doc,animations);
  const cse={geometry:{rect:e=>e.getBoundingClientRect()},schedulePipeline(a,b,c){jobs.set(++seq,[a,c]);return seq},cancel:id=>jobs.delete(id)};
  const motion={allowDecoration:()=>true,animate:(el,k,t)=>el.animate(k,t)};
  const roll=loadRoll()(motion,()=>1,cse);
  const update=n=>roll.update(el,n,String(n),0,true);
  update(1);update(2);update(3);
  assert.equal(jobs.size,1);
  const [read,write]=jobs.get(1);jobs.delete(1);
  const result=read();
  update(4);write(result);
  assert.equal(jobs.size,1);
  assert.equal(el.textContent,'1');
  assert.equal(animations.length,0);
  roll.stop();roll.stop();
  assert.equal(el.textContent,'4');assert.equal(jobs.size,0);
});

test('burst before first visible roll paints only the last number, then flushes trailing value on teardown',()=>{
  const animations=[],doc=makeDoc(animations),el=makeNode('span',doc,animations);
  const jobs=[];
  const cse={schedulePipeline(read,_,commit){jobs.push(()=>commit(read()));return jobs.length},cancel(){}};
  const roll=loadRoll()({allowDecoration:()=>true,animate:(n,f,t)=>n.animate(f,t)},()=>1,cse);
  for(let i=10;i<=15;i++)roll.update(el,i,String(i),0,true);
  assert.equal(jobs.length,1);
  jobs.shift()();
  assert.equal(el.textContent,'15');
  assert.equal(animations.length,0);
  roll.update(el,16,'16',0,true);
  roll.update(el,17,'17',0,true);
  roll.stop();
  assert.equal(el.textContent,'17');
});


test('running clock preserves the reel and matches places within minutes and seconds',async()=>{
  const {roll,element,animations}=setup();
  element.classList.add('cs-run-time');
  const tick=(m,s)=>roll.update(element,m*60+s,'深度探索中，用时'+m+'分'+s+'秒...',0,true,'clock');
  tick(4,9);
  const reel=element.children[0], minute=digits(element)[0];
  assert.ok(reel);
  tick(4,10);
  assert.deepEqual(tracks(element).map(n=>n.textContent),['90']);
  assert.equal(digits(element)[0],minute);
  animations.forEach(a=>a._resolve());
  await Promise.resolve();
  assert.equal(element.children[0],reel);
  assert.equal(element.textContent,'深度探索中，用时4分10秒...');
  assert.equal(tracks(element).length,0);
  const second=setup();
  second.element.classList.add('cs-run-time');
  const update=(n,t)=>second.roll.update(second.element,n,t,0,true,'clock');
  update(299,'4分59秒');
  update(300,'5分0秒');
  assert.deepEqual(tracks(second.element).map(n=>n.textContent),['45','90']);
  second.animations.forEach(a=>a._resolve());
  await Promise.resolve();
  assert.equal(second.element.textContent,'5分0秒');
});

test('hero placeholder pulses over a stationary theme-colour text gradient', () => {
  const css = expandCss(readFileSync(bundlePath, 'utf8'));
  assert.ok(css.includes('claude-placeholder-shine'), 'the placeholder pulse is bundled');
  assert.ok(css.includes('[class*=_composerHero] [data-composer-placeholder]'), 'only the hero placeholder is sheened, never the docked ellipsis');
  assert.ok(css.includes('data-cs-disabled~=stream') && css.includes('data-cs-paused'), 'the stream toggle and pause gate the sheen');
  assert.ok(css.includes('var(--dsw-alias-label-caption)') && css.includes('var(--dsw-alias-label-secondary)'), 'the sweep mixes through theme label colours, not fixed hex values');
  assert.ok(css.includes('@supports ((-webkit-background-clip:text) or (background-clip:text))'), 'browsers without text clipping keep the native placeholder colour');
  assert.ok(css.includes('background-clip:text'), 'the sheen only paints the glyphs');
  assert.ok(css.includes('animation:claude-placeholder-shine 7s'), 'the pulse holds a long rest between passes');
});
