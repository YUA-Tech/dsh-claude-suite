import assert from "node:assert/strict";
import test from "node:test";
import {createChatBinding,findChatRow} from "../../src/engine/chatBinding.js";

function fixture(){
  const pane={isConnected:true};
  const owner={isConnected:true,closest:()=>pane,contains:r=>r.owner===owner,
    getAttribute:()=>session.sessionId,querySelector:q=>q.includes("assistant")?answer:user};
  const row=key=>({owner,isConnected:true,getAttribute:()=>key,closest:()=>pane,matches:()=>true});
  let session={sessionId:"id"},answer=row("a"),user=row("u"),reads=0,off=0,wakes=0,activations=0;
  const listeners=[];
  const chat={order:["u","a"],nodes:{get(k){reads++;return {kind:k==="a"?"assistant-step":k==="u"?"user":"tool"}}}};
  const source={getSnapshot:()=>chat,subscribe(){activations++}};
  const view={target:key=>key==="chat"?source:null,
    openTurn:{getSnapshot:()=>1,subscribe(fn){listeners.push(fn);return ()=>off++}}};
  const host={sessions:{binding:()=>session},uiConversation:{binding:()=>view}};
  const bridge=createChatBinding(host,{CSS:{escape:String}},"pane","assistant",()=>wakes++);
  return {pane,owner,bridge,chat,answer,listeners,source,
    read:()=>bridge.read(pane,owner),replace:()=>session={sessionId:"id"},
    counts:()=>({reads,off,wakes,activations})};
}

test("binding generation is distinct from session ID and cached DOM cannot cross panes",()=>{
  const f=fixture();
  assert.equal(f.read().last,f.answer);
  f.replace(); f.read();
  assert.equal(f.counts().off,1);
  f.listeners[0]();
  f.answer.closest=()=>({});
  assert.equal(f.read(),undefined);
  f.owner.isConnected=false;
  f.bridge.prune(); f.bridge.clear();
  assert.deepEqual(f.counts(),{reads:6,off:2,wakes:0,activations:0});
});

test("long tool trails and unavailable host stores fall back without activation",()=>{
  const f=fixture();
  f.chat.order.push(...Array(10000).fill("tool"));
  assert.equal(f.read(),undefined);
  assert.equal(f.counts().reads,48);
  f.source.getSnapshot=()=>{throw Error("unmounted")};
  assert.equal(f.read(),undefined);
  assert.equal(f.bridge.snapshot().panes,0);
  assert.equal(f.bridge.snapshot().fallback,2);
  assert.equal(f.counts().activations,0);
});

test("identical node keys are scoped to their owner session and ambiguous matches are skipped",()=>{
  const row=id=>({closest:()=>({getAttribute:()=>id})});
  const rows=[row("a"),row("b")];
  const find=()=>findChatRow({CSS:{escape:String},document:{querySelectorAll:()=>rows}},"b","1","response");
  assert.equal(find(),rows[1]);
  rows.push(row("b"));assert.equal(find(),undefined);
  rows.splice(1);assert.equal(find(),undefined);
});

test("a new prompt without a reply cannot reuse the previous turn",()=>{
  const f=fixture();
  assert.equal(f.read().last,f.answer);
  f.chat.order.push("u");
  assert.equal(f.read(),undefined);
});
