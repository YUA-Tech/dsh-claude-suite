import test from "node:test";
import assert from "node:assert/strict";
import initSidebar from "../../src/sidebar/sidebar.js";
import {closeIdleSession} from "../../lib/server/session-lifecycle.js";

const sidebar=initSidebar({},{},{},{},{},{});
const React={createElement:(tag,props,...children)=>({tag,props,children})};
test("existing native sidebar is not replaced",()=>{
  const slots={entriesOfSlot:()=>[{}],register:assert.fail};
  sidebar.installCodexSidebar({slots},React,{env:{}});
});
for (const full of [true,false]) test("safe sidebar opens and creates sessions after "+(full?"init failure":"missing services"),()=>{
  const calls=[];
  let View;
  const host={
    sessions:new Map([["temp",{id:"temp",displayTitle:"temporary"}]]),
    uiWorkspace:{startSession(){calls.push("new")},openSession(id){calls.push(id)}},
    slots:{entriesOfSlot:()=>[],subscribe(){},register({name},render){
      assert.equal(name,"sidebar");View=render;return ()=>calls.push("off");
    }},
    ...(full?{layout:{},locale:{},effect(){throw Error("incompatible locale")}}:{})
  };
  const off=sidebar.installCodexSidebar(host,React,{env:{}});
  const tree=View({});
  assert.equal(tree.props["data-csb-fallback"],"1");
  function click(n) {
    if(!n?.props)return;
    if(n.tag==="button") n.props.onClick();
    n.children.forEach(click);
  }
  click(tree);
  off();
  assert.deepEqual(calls,["new","temp","off"]);
});
test("Cordis getEffects is preferred and a changed owner is never closed",async()=>{
  const id="temp", session={id}, symbol=Symbol.for("cordis.effect"), meta={};
  const agent={id,session,phase:{kind:"idle"},scope:{rawDispose:{[symbol]:meta}},
    loopCtx:{fiber:{getEffects:()=>[{label:"agentLoop.scope(temp)",children:[meta]}],
      get _disposables(){throw Error("private loop access")}}}};
  const close=()=>{ctx.agents.clear();ctx.sessions.clear()};
  close[symbol]={label:"agentLoop.lifecycle(temp)"};
  const ctx={agents:new Map([[id,agent]]),sessions:new Map([[id,session]]),
    get:()=>({ctx:{fiber:{_disposables:[close]}}})};
  const req={id,session,agent};
  assert.equal(await closeIdleSession(ctx,req),true);
  ctx.agents.set(id,agent);ctx.sessions.set(id,session);
  let called=false;
  assert.equal(await closeIdleSession(ctx,req,()=>{
    ctx.agents.set(id,{...agent});
    return ()=>{called=true};
  }),false);
  assert.equal(called,false);
});
