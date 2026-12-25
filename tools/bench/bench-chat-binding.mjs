// Compare just the lookup work. No wall-clock threshold or end-to-end FPS claim.
import {chromium} from "playwright-core";
import {build} from "esbuild";
import assert from "node:assert/strict";
// Optionally pass the path to an extracted DSH chat-snapshot-builder.ts with
// its build dependencies installed. DSH code is never bundled in the plugin.
const builder=process.argv[2] && await build({entryPoints:[process.argv[2]],globalName:"dsh",bundle:true,write:false});
const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{channel:"chrome"});
try {
  const page=await browser.newPage();
  const code=await build({stdin:{contents:'export * from "./src/engine/chatBinding.js";export * from "./src/engine/paneTail.js"',resolveDir:process.cwd()},globalName:"api",bundle:true,write:false});
  await page.addScriptTag({content:code.outputFiles[0].text});
  if (builder) await page.addScriptTag({content:builder.outputFiles[0].text});
  const r=await page.evaluate(()=>{
    const pane=document.createElement("main");
    document.body.append(pane);
    const user='[data-chat-flow-kind="user"]';
    const response='[data-chat-flow-kind="assistant-step"][data-chat-group-part="response"]';
    const boundary="main,[hidden]";
    pane.innerHTML='<section data-conversation-session="s">'+
      '<div data-chat-flow-kind="user"></div><div data-chat-flow-kind="assistant-step" data-chat-group-part="response"></div>'.repeat(1000)+
      '<article data-chat-flow-kind="user" data-chat-node-key="u"></article>'+
      '<article data-chat-flow-kind="assistant-step" data-chat-group-part="response" data-chat-node-key="a"><pre>'+
      '<span>line</span>'.repeat(3000)+'</pre></article></section>';
    const owner=pane.firstElementChild;
    const binding={sessionId:"s"};
    let chat={order:["u","a"],nodes:{get:key=>({kind:key==="u"?"user":"assistant-step"})}};
    const factory=window.dsh?.chatViewDefinition;
    if (factory) {
      const store=factory.create(), turn={turn:1,status:"open",data:new Map()};
      const location={kind:"step",turn,step:{step:1,data:new Map()}};
      const base={target:"chat",location,visibility:"visible"};
      const u={...base,kind:"user",key:"u",anchorSeq:1,groupTree:"exchange",
        data:{kind:"user",seq:1,time:1,content:[],source:{kind:"human"}}};
      const a={...base,kind:"assistant-step",key:"a",anchorSeq:2,
        data:{turn:1,step:1,status:"running",blocks:[{kind:"text",text:"A"}]}};
      const timeline={turnOrder:[1],turns:new Map([[1,turn]])};
      chat=store.replace({nodes:[u,a],timeline});
      for(let i=1;i<=100;i++){
        const node={...a,data:{...a.data,blocks:[{kind:"text",text:"A".repeat(i)}]}};
        chat=store.apply({upserts:[node],timeline,changedTurns:[1]});
        if(chat.order.at(-1)!=="a" || chat.nodes.get("a").data.blocks[0].text.length!==i)
          throw Error("Unexpected DSH snapshot");
      }
    }
    const host={sessions:{binding:()=>binding},uiConversation:{binding:()=>({target:()=>({getSnapshot:()=>chat})})}};
    const bridge=api.createChatBinding(host,window,boundary,response,()=>{});
    const old=()=>api.paneTail(pane,user+","+response,boundary);
    const current=()=>bridge.read(pane,owner);
    let scans=0;
    const query=pane.querySelectorAll.bind(pane);
    pane.querySelectorAll=(...args)=>{scans++;return query(...args)};
    const exact=result=>result?.last===owner.lastElementChild && result.user===owner.lastElementChild.previousElementSibling;
    const run=fn=>{
      scans=0;
      const t=performance.now();
      for(let i=0;i<250;i++)if(!exact(fn())) throw Error("wrong row");
      return {ms:performance.now()-t,scans};
    };
    const fallback=run(old),native=run(current);
    const snapshot=bridge.snapshot();
    owner.lastElementChild.hidden=true;
    const rejected=!current();
    bridge.clear();
    return {builder:!!factory,fallback,native,snapshot,rejected};
  });
  console.log(r);
  assert.equal(r.builder,!!builder);
  assert.ok(!r.fallback.scans && !r.native.scans && r.rejected && r.snapshot.hits===250);
} finally {await browser.close()}
