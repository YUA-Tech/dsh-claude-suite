import test from "node:test";
import assert from "node:assert/strict";
import {paneTail} from "../../src/engine/paneTail.js";
import {createFramePressure} from "../../src/engine/framePressure.js";
import initPreferences from "../../src/features/preferences.js";
import initCommon from "../../src/engine/common.js";

test("tail discovery ignores hidden and nested rows and bounds large subtrees",()=>{
  let scans=0;
  const pane={querySelectorAll(){scans++;return [user,response,hidden]}};
  const row=(kind,previousElementSibling,owner=pane)=>({
    previousElementSibling,parentElement:pane,closest:()=>owner,
    matches:()=>true,getAttribute:()=>kind,
  });
  const user=row("user"),response=row("assistant-step",user),hidden=row("assistant-step",response,{});
  pane.lastElementChild=hidden;
  assert.deepEqual(paneTail(pane,"rows","scope"),{last:response,user});
  assert.equal(scans,0);
  let cursor=hidden;
  for(let i=0;i<250;i++)cursor=cursor.lastElementChild={parentElement:cursor,matches:()=>false};
  assert.deepEqual(paneTail(pane,"rows","scope"),{last:response,user});
  assert.equal(scans,1);
});

test("offscreen adaptive default respects persisted boolean preferences",()=>{
  const prefs=initPreferences(initCommon());
  for(const mode of [undefined,true,false,"auto"]){
    const store=prefs.createPrefsStore({localStorage:{getItem:()=>JSON.stringify({historyLayout:mode})}},{});
    assert.equal(store.read().historyLayout,mode??"auto");
  }
});

test("sustained alternate-frame misses trigger adaptation while one miss does not",()=>{
  for(const hz of [60,120,240]){
    const changes=[], monitor=createFramePressure({},level=>changes.push(level));
    const frame=1000/hz;
    for(let i=0;i<5;i++)monitor.sample(.1,frame,frame);
    monitor.sample(.1,frame,2*frame);
    monitor.sample(.1,frame,frame);
    assert.deepEqual(changes,[]);
    for(let i=0;i<8;i++)monitor.sample(.1,frame,2*frame);
    assert.deepEqual(changes,[1,2]);
  }
});
