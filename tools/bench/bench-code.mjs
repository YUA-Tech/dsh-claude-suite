// CHROMIUM=/path/to/chrome node tools/bench/bench-code.mjs [baseline/src]
import {readFileSync} from "node:fs";
import {build} from "esbuild";
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try {
  for(const dir of [process.argv[2],"src"].filter(Boolean)){
    const bundle=await build({entryPoints:[dir+"/engine/streamFade.js"],bundle:true,write:false,globalName:"fade"});
    const page=await browser.newPage();
    if(process.env.SLOWDOWN) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate",{rate:Number(process.env.SLOWDOWN)});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    const thinking=await build({entryPoints:[dir+"/features/thinking.js"],bundle:true,write:false,globalName:"thinking"});
    await page.addScriptTag({content:thinking.outputFiles[0].text});
    await page.addStyleTag({content:readFileSync(dir+"/css/studio.css","utf8")});
    const result=await page.evaluate(async()=>{
      document.documentElement.dataset.csMotion="on";
      document.documentElement.style.setProperty("--dsl-code-block-background","white");
      document.body.innerHTML='<main data-conversation-session><section data-step-process><div data-step-process-content><article data-streaming>'+
        '<p>历史分析 <b>上下文</b> 继续输出</p>'.repeat(500)+'<div class="md-code-block" data-code-wrap="false"><div data-code-block-content><pre><code></code></pre></div></div></article></div></section><div data-chat-running="true"><div class="_runningContent"><i class="_runningIcon"></i></div></div></main>';
      const root=document.querySelector("article"),code=root.querySelector("code");
      let filter;
      const stop=thinking.default()({env:window,domBus:{subscribe(fn){filter=fn;return ()=>{};}}});
      if(!document.querySelector(".cs-thinking")) throw Error("Missing indicator");
      const body=root.parentElement;
      const paragraph=document.createElement("p");
      paragraph.innerHTML="<strong>思考</strong>";
      const churn={type:"childList",target:body,addedNodes:[],removedNodes:[paragraph]};
      const refresh=filter(churn);
      if(!filter({...churn,target:body.parentElement})) throw Error("Missed step header");
      stop();
      let work=0;
      const time=fn=>{const start=performance.now();fn();work+=performance.now()-start};
      const ctrl=fade.createStreamFadeController({env:window,studio:{blocked:()=>false,speed:()=>1},
        media:{matches:()=>false},cse:{schedule:fn=>requestAnimationFrame(t=>time(()=>fn(t))),cancel:id=>cancelAnimationFrame(id)}});
      if(!ctrl.supported) throw Error("Highlight API required");
      ctrl.syncRoot(root);
      const observer=new MutationObserver(records=>time(()=>ctrl.ingest(root,records)));
      observer.observe(root,{childList:true,subtree:true,characterData:true,characterDataOldValue:true});
      const hasEdges=()=>getComputedStyle(code.parentElement).backgroundImage.includes("gradient");
      const edgesDuring=hasEdges();
      const gaps=[];
      const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      let prev=await next();
      for(let i=0;i<60;i++){
        code.innerHTML='<span class="token">const value = 42;</span>\n'.repeat(300+i);
        code.lastChild.appendData("// "+i);
        const t=await next();gaps.push(t-prev);prev=t;
      }
      await next();
      const {rebuilds,nodesVisited}=ctrl.snapshot().stats;
      const p=document.createElement("p");p.textContent="恢复正文";root.append(p);
      await next();await next();
      const resumed=ctrl.snapshot().items>0;
      observer.disconnect();ctrl.dispose();
      root.removeAttribute("data-streaming");
      return {edgesDuring,edgesAfter:hasEdges(),refresh,rebuilds,nodesVisited,workMs:+work.toFixed(2),p95:gaps.sort((a,b)=>a-b)[56],resumed};
    });
    console.log(dir,result);
    assert.ok(result.resumed);
    if(dir==="src"){assert.equal(result.rebuilds,0);assert.equal(result.refresh,false);assert.equal(result.edgesDuring,false);assert.ok(result.edgesAfter);}
    await page.close();
  }
} finally {await browser.close()}
