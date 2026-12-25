import test from "node:test";
import assert from "node:assert/strict";
import resources from "../../src/engine/resources.js";
import history from "../../src/features/history.js";
import spatial from "../../src/engine/spatial.js";
import domIndex from "../../src/engine/domIndex.js";
import studio from "../../src/features/createStudio.js";

test("history waits for all three gates, resumes once and releases queued work",()=>{
  const document = new EventTarget();
  document.hidden = true;
  document.head={append(){}};
  document.createElement=()=>({remove(){}});
  const env={document,CSS:{supports:()=>true},ResizeObserver:class{},MutationObserver:class{observe(){} disconnect(){}}};
  let pressure=2, fast=true, onPressure, onIdle, runs=0, pending=0;
  const cse={enabled:()=>true,resources:resources().createResourceCore(),
    guard:{boundary:()=>({run:fn=>fn()})},
    motion:{pressure:()=>pressure,onPressure(fn){onPressure=fn;return ()=>{onPressure=null}}},
    schedule(){runs++;return ++pending},cancel(){pending--}};
  const dispose=history({}, {}, {}, domIndex()).installHistoryLayout(env,cse,()=>()=>{},
    ()=>({historyLayout:true}),null,{isScrollingFast:()=>fast,onScrollIdle(fn){onIdle=fn;return ()=>{onIdle=null}}});
  document.hidden=false;
  document.dispatchEvent(new Event("visibilitychange"));
  fast=false; onIdle();
  assert.equal(runs,0);
  pressure=0; onPressure(); onIdle();
  assert.equal(runs,1);
  dispose();
  assert.equal(pending,0);
  assert.equal(onIdle,null);
  assert.equal(onPressure,null);
});

test("scroll idle is scoped and does not carry fling velocity into a settled read",()=>{
  let now=0, fire;
  const core=spatial({},{}).createSpatialCore({performance:{now:()=>now},setTimeout(fn){fire=fn;return 1},clearTimeout(){}},{});
  const pane={scrollTop:0,scrollHeight:1000,clientHeight:300};
  const calls=[];
  const off=core.onScrollIdle(el=>calls.push(el));
  core.scrollState(pane);
  now=10; pane.scrollTop=200; core.scrollState(pane);
  assert.ok(core.isScrollingFast(pane));
  now=150; fire(); core.scrollState(pane);
  assert.equal(core.isScrollingFast(pane),false);
  assert.deepEqual(calls,[pane]);
  off();
});

test("Studio publishes one policy snapshot per real change and releases root state",()=>{
  const api=studio()();
  const attrs=new Map();
  const root={style:{removeProperty(){}},getAttribute:k=>attrs.get(k),removeAttribute:k=>attrs.delete(k),
    toggleAttribute(k,v){if(v)attrs.set(k,"");else attrs.delete(k)}};
  const env=new EventTarget();
  env.document=Object.assign(new EventTarget(),{documentElement:root,visibilityState:"visible"});
  let calls=0;
  api.subscribe(()=>calls++);
  const dispose=api.install({env,media:{matches:()=>false,subscribe:()=>()=>{}},
    cse:{resources:resources().createResourceCore(),style:{attribute(el,k,v){attrs.set(k,v)},property(){}},
      motion:{refresh(){api.policy(env.document.hidden?"quiet":null)}}},
    cssCompute:{invalidate(){},onInvalidate:()=>()=>{}}});
  assert.equal(calls,1);
  for(const hidden of [true,true,false]){
    env.document.hidden=hidden;
    env.document.visibilityState=hidden?"hidden":"visible";
    env.document.dispatchEvent(new Event("visibilitychange"));
    assert.equal(attrs.has("data-cs-paused"),hidden);
    assert.equal(api.blocked("stream"),hidden);
  }
  assert.equal(calls,3);
  dispose();
  assert.equal(attrs.size,0);
});
