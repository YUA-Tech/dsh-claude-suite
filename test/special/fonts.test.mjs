import initFontRuntime from "../../src/engine/fontRuntime.js";
import { expandCss } from "../../tools/build/cssCodec.mjs";
import initCommon from "../../src/engine/common.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { FONTS, serveFont } from '../../lib/server/fonts.js';

/**
 * Fonts, kept apart from the everyday tests.
 *
 * What lives here is the behaviour a font change can break: the remote transport
 * (bounded queue, abort, retry, stale responses, blob validation), the catalog's
 * byte-derived identity, and the file validation that keeps a malformed WOFF2 out
 * of the served set. The route inventory itself — every pinned route, header and
 * content hash — is `npm run fonts`, which is not a test and runs on demand.
 */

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

function getFontRuntime(globals = {}) {
  // Use the source for normal requests. Clock and URL overrides need the isolated bundle.
  if (!Object.keys(globals).length) return initFontRuntime(initCommon());
  const { loaded, React, window } = loadClient(true, { Blob, ...globals });
  loaded.factory(n => n === 'react' ? React : null);
  return window.getFontRuntime();
}
function fontFixture() {
  const b = Buffer.alloc(64); b.write('wOF2'); b.writeUInt32BE(b.length, 8); return b;
}
function fakeFontStyle(ranges, fetch) {
  let handler; const paths = ranges.map((_,i)=>`/claude-suite-font/test-${i}.woff2`);
  const rules = ranges.map((range,i)=>{
    const values = new Map([['font-family','Test Face'],['font-weight','400 800'],['font-style','normal'],['unicode-range',range],['src',`url("https://desktop.invalid/${paths[i].slice(1)}")`]]);
    return {type:5,style:{getPropertyValue:k=>values.get(k)||'',setProperty:(k,v)=>values.set(k,v)}};
  });
  const style = { isConnected:true,sheet:{cssRules:rules} };
  const env = {document:{baseURI:'https://desktop.invalid/',fonts:{addEventListener:(_,fn)=>{handler=fn},removeEventListener:()=>{handler=null}}},__DSH_TRANSPORT__:{fetch}};
  const css = paths.map(p=>`@font-face{src:url("${p}")}`).join('');
  return {style,env,css,rules,fire:faces=>handler?.({fontfaces:faces}),paths};
}
const faceFor = unicodeRange => ({family:'Test Face',weight:'400 800',style:'normal',unicodeRange});
const tick = () => new Promise(resolve=>setTimeout(resolve,10));

const goodResponse = () => new Response(fontFixture(), { headers: { 'content-type': 'font/woff2' } });

test('remote font recovery targets only the failed unicode subset and deduplicates events', async()=>{
  const calls=[]; const f=fakeFontStyle(['U+0000-00FF','U+0400-04FF'],async(path)=>{calls.push(path);return new Response(fontFixture(),{headers:{'content-type':'font/woff2'}})});
  const runtime=getFontRuntime(); const dispose=runtime.installSuiteStyle(f.style,f.css,f.env);
  try {
    f.fire([faceFor('U+0-FF')]); f.fire([faceFor('U+0-FF')]); await tick();
    assert.deepEqual(calls,['api'+f.paths[0]]);
    assert.match(f.rules[0].style.getPropertyValue('src'),/blob:/);
    assert.doesNotMatch(f.rules[1].style.getPropertyValue('src'),/blob:/);
    f.fire([faceFor(undefined)]); await tick(); assert.equal(calls.length,1);
  } finally {dispose()}
});

test('font blob validation rejects malformed or oversized responses and accepts unknown length', async()=>{
  const {readBoundedFontBlob}=getFontRuntime();
  const good=fontFixture(); const malformed=Buffer.from(good);malformed.writeUInt32BE(999,8);
  assert.equal(await readBoundedFontBlob(new Response(malformed),64),null);
  assert.equal(await readBoundedFontBlob(new Response(good),65),null);
  assert.equal(await readBoundedFontBlob(new Response(good),33*1024*1024),null);
  assert.equal((await readBoundedFontBlob(new Response(good),null)).size,64);
});

test('remote font requests are bounded to two, disposal cancels them, and a transport that ignores abort still frees its slot', async () => {
  const calls = [], responses = [];
  const f = fakeFontStyle(['U+0-FF', 'U+100-1FF', 'U+200-2FF'], (path, init) => new Promise(resolve => { calls.push([path, init.signal]); responses.push(resolve); }));
  const dispose = getFontRuntime().installSuiteStyle(f.style, f.css, f.env);
  f.fire(['U+0-FF', 'U+100-1FF', 'U+200-2FF'].map(faceFor));
  await tick();
  assert.equal(calls.length, 2, 'the queue is bounded to two');
  dispose();
  assert.ok(calls.every(([, signal]) => signal.aborted), 'disposal aborts what is in flight');
  for (const resolve of responses) resolve(goodResponse());
  await tick();
  assert.equal(calls.length, 2, 'a response that arrives after disposal starts nothing');
  assert.ok(f.rules.every(r => !r.style.getPropertyValue('src').includes('blob:')), 'and writes nothing');

  // A transport that ignores abort must still give its slot back when the request
  // times out, otherwise two stuck faces would block every later font forever.
  const stuck = [];
  const g = fakeFontStyle(['U+0-FF', 'U+100-1FF', 'U+200-2FF'], path => { stuck.push(path); return new Promise(() => {}); });
  const end = getFontRuntime({ setTimeout: (fn, ms) => setTimeout(fn, ms === 10000 ? 5 : ms) }).installSuiteStyle(g.style, g.css, g.env);
  try {
    g.fire(['U+0-FF', 'U+100-1FF', 'U+200-2FF'].map(faceFor));
    await tick(); await tick();
    assert.equal(stuck.length, 3, 'a slot held by a transport that ignores abort is released on timeout');
  } finally { end(); }
});

test('shared path joins inflight weights and revokes exactly once on scope disposal',async()=>{
  let count=0,finish;
  const revoked=[];
  class TestURL extends URL {static revokeObjectURL(url){revoked.push(url);super.revokeObjectURL(url)}}
  const f=fakeFontStyle(['U+4E00','U+4E00'],()=>{count++;return new Promise(resolve=>finish=resolve)});
  const src=rule=>rule.style.getPropertyValue('src');
  f.rules[1].style.setProperty('src',src(f.rules[0]));
  f.rules[1].style.setProperty('font-weight','900');
  const dispose=getFontRuntime({URL:TestURL}).installSuiteStyle(f.style,f.css,f.env);
  const a=faceFor('U+4E00'),b={...a,weight:'900'};
  f.fire([a]);await tick();f.fire([b]);finish(goodResponse());await tick();f.fire([a,b]);
  assert.equal(count,1);assert.match(src(f.rules[0]),/blob:/);assert.equal(src(f.rules[0]),src(f.rules[1]));
  dispose();dispose();assert.equal(revoked.length,1);
});
test('transport retries transient failures once, never retries malformed fonts or after disposal',async()=>{
  const cases=[503,500,404,200,0,408];
  const counts=cases.map(()=>0);
  const ends=cases.map((status,i)=>{
    const f=fakeFontStyle(['U+4E00'],async()=>{
      counts[i]++;
      if(status===0)throw Error('offline');
      if(status===503&&counts[i]===2)return goodResponse();
      return new Response('bad',{status,headers:{'content-type':'font/woff2'}});
    });
    const end=getFontRuntime().installSuiteStyle(f.style,f.css,f.env);
    f.fire([faceFor('U+4E00')]);return {end,f};
  });
  await tick();ends[5].end();
  await new Promise(r=>setTimeout(r,580));
  assert.deepEqual(counts,[2,2,1,1,2,1]);
  assert.match(ends[0].f.rules[0].style.getPropertyValue('src'),/blob:/);
  for(const {end,f} of ends){f.fire([faceFor('U+4E00')]);end()}
});
test('font completion invalidates geometry once per relevant batch and leaves unrelated fonts alone',()=>{
  const events=[];
  const fn=getFontRuntime().syncFonts({geometry:{invalidate:()=>events.push('geometry')}},{notifyLayoutShift:key=>events.push(key)});
  fn({fontfaces:[]});fn({fontfaces:[{family:'Other'}]});
  fn({fontfaces:[{family:'"Claude Suite Han Serif"'},{family:'EB Garamond Variable'}]});
  assert.deepEqual(events,['geometry','fonts']);
});

test('timeout retries once and ignores a stale response after successful recovery',async()=>{
  let late,calls=0,cancelled=false;
  const f=fakeFontStyle(['U+4E00'],()=>{
    if(++calls===1)return new Promise(resolve=>late=resolve);
    return Promise.resolve(goodResponse());
  });
  const runtime=getFontRuntime({setTimeout:(fn,ms)=>setTimeout(fn,ms===10000?20:ms===250?5:ms)});
  const dispose=runtime.installSuiteStyle(f.style,f.css,f.env);
  try{
    f.fire([faceFor('U+4E00')]);
    await new Promise(resolve=>setTimeout(resolve,100));
    assert.equal(calls,2);
    const src=()=>f.rules[0].style.getPropertyValue('src');
    const saved=src();assert.match(saved,/blob:/);
    late({body:{cancel(){cancelled=true}}});await tick();
    assert.equal(cancelled,true);assert.equal(src(),saved);
  }finally{dispose()}
});


test('the catalog serves only known WOFF2 files and derives its ETag from the bytes', async () => {
  const { EB_GARAMOND_FILES, loadEbGaramondFonts } = await import('../../lib/server/fonts.js');
  assert.equal(new Set(EB_GARAMOND_FILES.map(f => f.route)).size, EB_GARAMOND_FILES.length, 'routes are unique');
  const dir = mkdtempSync(join(tmpdir(), 'cs-font-'));
  try {
    mkdirSync(join(dir, 'files'));
    const desc = EB_GARAMOND_FILES[0];
    const bytes = Buffer.alloc(64); bytes.write('wOF2'); bytes.writeUInt32BE(bytes.length, 8);
    writeFileSync(join(dir, 'files', desc.filename), bytes);
    writeFileSync(join(dir, 'files', EB_GARAMOND_FILES[1].filename), 'not a font');
    assert.deepEqual(loadEbGaramondFonts(null), [], 'no directory means no faces');
    const fonts = loadEbGaramondFonts(dir);
    assert.equal(fonts.length, 1, 'only the file that really is a WOFF2 is served');
    const font = fonts[0];
    assert.equal(font.route, desc.route);
    assert.equal(font.etag, `"${createHash('sha256').update(bytes).digest('hex')}"`, 'the ETag is derived from the bytes');
    const res = await serveFont(font, new Request('http://x' + font.route));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'font/woff2');
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
    assert.equal((await serveFont(font, new Request('http://x' + font.route, { headers: { 'if-none-match': font.etag } }))).status, 304);
    assert.equal((await serveFont(font, new Request('http://x' + font.route, { method: 'POST' }))).status, 405);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a deleted or replaced font cannot return stale immutable metadata or a false 304', async t=>{
 const {EB_GARAMOND_FILES,loadEbGaramondFonts}=await import('../../lib/server/fonts.js');
 const dir=mkdtempSync(join(tmpdir(),'cs-font-replace-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 mkdirSync(join(dir,'files'));const path=join(dir,'files',EB_GARAMOND_FILES[0].filename);
 const bytes=Buffer.alloc(64);bytes.write('wOF2');bytes.writeUInt32BE(bytes.length,8);writeFileSync(path,bytes);
 const [font]=loadEbGaramondFonts(dir);assert.ok(font);
 assert.equal((await serveFont(font,new Request('http://x',{method:'HEAD'}))).status,200);
 unlinkSync(path);let r=await serveFont(font,new Request('http://x',{headers:{'if-none-match':font.etag}}));assert.equal(r.status,404);assert.equal(r.headers.get('cache-control'),'no-store');
 bytes[55]=1;writeFileSync(path,bytes);r=await serveFont(font,new Request('http://x'));assert.equal(r.status,404);
});

test('font catalog rejects WOFF2 files with a false declared length',async t=>{
 const {EB_GARAMOND_FILES,loadEbGaramondFonts}=await import('../../lib/server/fonts.js');
 const dir=mkdtempSync(join(tmpdir(),'cs-font-header-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));mkdirSync(join(dir,'files'));
 const b=Buffer.alloc(64);b.write('wOF2');b.writeUInt32BE(65,8);writeFileSync(join(dir,'files',EB_GARAMOND_FILES[0].filename),b);
 assert.equal(loadEbGaramondFonts(dir).length,0);
});


test('WOFF2 magic rejects all 15 high-bit aliases', async t => {
  const { EB_GARAMOND_FILES, loadEbGaramondFonts } = await import('../../lib/server/fonts.js');
  const dir = mkdtempSync(join(tmpdir(), 'header-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'files'));
  const bytes = Buffer.alloc(48);
  bytes.writeUInt32BE(48, 8);
  for (let mask = 0; mask < 16; mask++) {
    bytes.write('wOF2');
    for (let i = 0; i < 4; i++) if (mask & (1 << i)) bytes[i] |= 128;
    writeFileSync(join(dir, 'files', EB_GARAMOND_FILES[0].filename), bytes);
    assert.equal(loadEbGaramondFonts(dir).length, mask ? 0 : 1);
  }
});

test('the four chat font modes and the serif and mono families survive in the bundle', () => {
  const css = expandCss(readFileSync(new URL('../../lib/client.js', import.meta.url), 'utf8'));
  for (const mode of ['serif', 'sans', 'system', 'readable']) {
    assert.ok(new RegExp(`data-claude-chat-font=${mode}\\b`).test(css), `chat font mode ${mode} is gone`);
  }
  assert.ok(css.includes('var(--claude-suite-font-serif)'), 'the serif family rule is gone');
  assert.ok(css.includes('var(--claude-suite-font-mono)'), 'the mono family rule is gone');
});

test("font recovery retries a missing sheet and skips unrelated ranges", async () => {
  const calls = [];
  const f = fakeFontStyle(["U+0400-04FF"], async path => {
    calls.push(path);
    return goodResponse();
  });
  const dispose = getFontRuntime().installSuiteStyle(f.style, f.css, f.env);
  try {
    const sheet = f.style.sheet;
    f.style.sheet = null;
    f.fire([faceFor("U+400-4FF")]);
    f.style.sheet = sheet;
    const get = f.rules[0].style.getPropertyValue;
    let ranges = 0;
    f.rules[0].style.getPropertyValue = key => {
      if (key === "unicode-range") ranges++;
      return get(key);
    };
    f.fire([{...faceFor("U+400-4FF"), family:"Other"}]);
    assert.equal(ranges, 0);
    f.fire([faceFor("U+400-4FF")]);
    await tick();
    assert.deepEqual(calls, ["api"+f.paths[0]]);
    assert.equal(ranges, 1);
  } finally { dispose(); }
});

test("import and route registration never open a WOFF2 shard",async()=>{
  const {execFileSync}=await import("node:child_process");
  const code=`
    import fs from "node:fs";
    import fsp from "node:fs/promises";
    import {syncBuiltinESMExports} from "node:module";
    import assert from "node:assert/strict";
    let reads=0;
    for(const [api,name] of [[fs,"openSync"],[fs,"readFileSync"],[fsp,"open"],[fsp,"readFile"]]){
      const original=api[name];
      api[name]=function(path,...rest){
        if(String(path).endsWith(".woff2")) reads++;
        return original.call(this,path,...rest);
      }
    }
    syncBuiltinESMExports();
    const {registerFontRoutes,FONTS,serveFont}=await import("./lib/server/fonts.js");
    let routes=0;
    const service={register(){routes++}};
    registerFontRoutes({inject:(_,install)=>install({effect:fn=>fn(),webServer:service,connection:{fetch:service}})});
    assert.equal(routes,230);
    assert.equal(reads,0);
    const font=FONTS[0];
    const responses=await Promise.all(Array.from({length:16},(_,i)=>
      serveFont(font,new Request("http://localhost/", i===0?{method:"HEAD"}:i===1?{headers:{"if-none-match":font.etag}}:{}))));
    assert.equal(reads,1);
    assert.equal(responses[0].status,200);
    assert.equal(responses[1].status,304);
    for(const r of responses.slice(2))assert.equal((await r.arrayBuffer()).byteLength,font.size);
  `;
  execFileSync(process.execPath,["--input-type=module","-e",code]);
});

test("first request validates pinned content before HEAD and 304, failed reads can retry",async t=>{
  const dir=mkdtempSync(join(tmpdir(),"suite-lazy-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const abs=join(dir,"temporary.woff2"),font={...FONTS[0],abs};
  const bytes=readFileSync(FONTS[0].abs);
  const call=()=>serveFont(font,new Request("http://localhost/",{method:"HEAD",headers:{"if-none-match":font.etag}}));
  assert.equal((await call()).status,404);
  const bad=Buffer.from(bytes);bad[bad.length-1]^=1;
  writeFileSync(abs,bad);
  assert.equal((await call()).status,404);
  writeFileSync(abs,bytes);
  assert.equal((await call()).status,304);
  unlinkSync(abs);
  assert.equal((await call()).status,404);
});

test("serif fallback faces reuse the shipped metrics and never add a request",()=>{
  const faces=[...readFileSync(new URL('../../src/css/fonts.css',import.meta.url),'utf8')
    .matchAll(/@font-face\{([^}]*)\}/g)].map(m=>m[1])
    .filter(text=>text.includes('Claude Suite Serif Fallback'));
  assert.equal(faces.length,2,"one normal and one italic fallback face");
  // The percentages come from EB Garamond's hhea table (1007/1000, 298/1000),
  // the same numbers the Han serif face already uses, so the two fallbacks
  // keep the same line box as the webfont instead of shifting on swap.
  const runtime=readFileSync(new URL('../../src/main.js',import.meta.url),'utf8');
  const han=runtime.match(/ascent-override:([\d.]+)%;descent-override:([\d.]+)%/);
  assert.ok(han,"Han serif face declares metric overrides");
  for(const face of faces){
    assert.match(face,/src:local\(/);
    assert.doesNotMatch(face,/url\(/,"fallback must not create a request");
    assert.match(face,/font-display:swap/);
    const ascent=Number(face.match(/ascent-override:([\d.]+)%/)?.[1]);
    const descent=Number(face.match(/descent-override:([\d.]+)%/)?.[1]);
    const gap=Number(face.match(/line-gap-override:([\d.]+)%/)?.[1]);
    for(const value of [ascent,descent,gap]){
      assert.ok(Number.isFinite(value)&&value>=0&&value<200,`${value} is a sane metric`);
    }
    assert.equal(ascent,Number(han[1]),"ascent matches the shipped metric");
    assert.equal(descent,Number(han[2]),"descent matches the shipped metric");
    assert.equal(gap,0,"EB Garamond declares no line gap");
  }
  const stack=readFileSync(new URL('../../src/css/typography.css',import.meta.url),'utf8')
    .match(/--claude-suite-font-serif:([^;]+);/)?.[1];
  assert.ok(stack?.includes('"Claude Suite Serif Fallback"'),"stack names the fallback family");
  // The fallback has to sit after the webfont (it is a fallback, not a replacement)
  // and before the generic families so it wins over Georgia.
  assert.ok(stack.indexOf('"Claude Suite Serif Fallback"')>stack.indexOf('"EB Garamond Variable"'));
  assert.ok(stack.indexOf('"Claude Suite Serif Fallback"')<stack.indexOf('Georgia'));
});
