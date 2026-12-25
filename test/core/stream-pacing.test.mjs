import test from "node:test";
import assert from "node:assert/strict";
import {advance, scanFence, installStreamPacing} from "../../src/engine/streamPacing.js";

const segmenter = new Intl.Segmenter(undefined,{granularity:"grapheme"});
const init = (text="中".repeat(48)) => ({text,length:0,last:0,tick:0,credit:0,scale:1,offset:0});
const step = (state,time,lag=0,pressure=0) => advance(state,time,1,lag,pressure,segmenter);

test("split fences respect delimiter length, language and CRLF",()=>{
  const s=init();
  let text="~~";
  assert.equal(scanFence(s,text),false);
  assert.equal(scanFence(s,text+="~~js\r\n~~~\n"),true);
  assert.equal(scanFence(s,text+="~~~"),true);
  assert.equal(scanFence(s,text+="~"),false);
  assert.equal(scanFence(s,text+="abc\n"),true);
  assert.equal(scanFence(s,text+="~~~~\n"),false);
});
test("graphemes stay intact at a reveal boundary",()=>{
  const s=init("👩🏽‍💻完成");
  step(s,15);
  assert.equal(s.text.slice(0,s.length),"👩🏽‍💻");
});
test("viewport lag slows reveal but converges and large bursts bypass pacing",()=>{
  const slow=init(), fast=init();
  for(let t=16;t<=64;t+=16){step(slow,t,1);step(fast,t)}
  assert.ok(slow.length<fast.length);
  for(let t=80;t<=1000;t+=16)step(slow,t,1);
  assert.equal(slow.length,slow.text.length);
  const s=init("a".repeat(2049));
  step(s,16);
  assert.equal(s.length,2049);
});
test("code, reasoning, pressure and offscreen updates have independent intervals",()=>{
  for(const [key,ms] of [["code",34],["reasoning",25],["outside",100],["pressure",40]]){
    const s=init();
    s[key]=true;
    const pressure=key==="pressure"?2:0;
    assert.equal(step(s,ms-1,0,pressure),false);
    assert.equal(step(s,ms,0,pressure),true);
    if(s.code||s.outside)assert.equal(s.length,s.text.length);
  }
});
test("binding respects foreign slot owners and later replacements",()=>{
  const original=()=>{}, other=()=>{};
  const entry={component:original,options:{key:"assistant-step"},registrant:"foreign"};
  const host={slots:{entries:()=>[entry]}};
  const React={useRef:original,useState:original,useLayoutEffect:original,createElement:original};
  const env={document:new EventTarget(),Intl,requestAnimationFrame:original};
  const bind=()=>installStreamPacing(host,React,{},null,null,env);
  const release=bind();
  assert.equal(entry.component,original);
  release();
  delete entry.registrant;
  const stop=bind();
  assert.notEqual(entry.component,original);
  entry.component=other;
  stop();
  assert.equal(entry.component,other);
});

test("code and reasoning coalesce while the viewport catches up",()=>{
  for(const kind of ["code","reasoning"]){
    const s=init();
    s[kind]=true;
    assert.equal(step(s,35,1),false);
    assert.equal(step(s,60,1),true);
  }
});

function mountPacer(){
  const ref={current:null}, frames=new Map();
  let id=0;
  const env={Intl,document:new EventTarget(),performance:{now:()=>0},
    requestAnimationFrame(fn){frames.set(++id,fn);return id},
    cancelAnimationFrame(key){frames.delete(key)}};
  const React={useRef:()=>ref,useState:()=>[0,()=>{}],
    useLayoutEffect:fn=>fn(),createElement:(_,props)=>props.node};
  const slot={options:{key:"assistant-step"},component:()=>{}};
  const dispose=installStreamPacing({slots:{entries:()=>[slot]}},React,{},null,null,env);
  return {dispose,frames,
    show(text,usage,status="running"){
      return slot.component({sessionId:"a",node:{key:"k",data:{status,usage,blocks:[{kind:"text",text}]}}});
    },
    tick(now){for (const [key,fn] of [...frames]){frames.delete(key);fn(now)}}
  };
}

test("the paced node keeps live usage updates and flushes on interruption",()=>{
  const p=mountPacer();
  const initial=p.show("A",1);
  assert.equal(p.show("AB",1),initial);
  const next=p.show("ABC",2);
  assert.equal(next.data.usage,2);
  assert.equal(next.data.blocks[0].text,"A");
  assert.equal(p.show("ABC",2,"interrupted").data.blocks[0].text,"ABC");
  assert.equal(p.frames.size,0);
  p.dispose();
});

test("a closing fence arriving before the scheduled frame commits code as a unit",()=>{
  const p=mountPacer();
  const start="~~~js\n";
  p.show(start);
  const body=start+"let a=1;\n".repeat(30);
  p.show(body);
  const end=body+"~~~\n";
  p.show(end);
  p.tick(40);
  assert.equal(p.show(end).data.blocks[0].text.length,end.length);
  p.dispose();
  assert.equal(p.frames.size,0);
});
