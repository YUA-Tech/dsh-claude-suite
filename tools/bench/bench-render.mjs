// CHROMIUM=/path/to/chrome node tools/bench/bench-render.mjs [baseline/src]
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {build} from "esbuild";
import {chromium} from "playwright-core";

const browser = await chromium.launch(process.env.CHROMIUM
  ? {executablePath:process.env.CHROMIUM} : {channel:"chrome"});
async function run(dir) {
  const page = await browser.newPage({viewport:{width:1024,height:760}});
  const errors = [];
  page.on("pageerror", error=>errors.push(error.message));
  const session = await page.context().newCDPSession(page);
  await session.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await session.send("Performance.getMetrics"))
    .metrics.map(entry=>[entry.name,entry.value]));
  const bundle = await build({entryPoints:[join(dir,"engine/streamFade.js")],
    globalName:"fade",bundle:true,write:false});
  await page.setContent('<div id="root"><div data-chat-flow></div></div>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  for (const file of ["conversation","stream","motion","reading"])
    await page.addStyleTag({content:readFileSync(join(dir,"css",file+".css"),"utf8")});
  await page.evaluate(()=>{
    const view=document.querySelector("#root");
    view.style.cssText="height:540px;width:720px;overflow:auto";
    view.firstChild.innerHTML='<article data-chat-turn data-chat-flow-key class="_markdown"><p>历史消息 <b>正文</b> <code>code</code></p></article>'.repeat(1000);
    view.scrollTop=view.scrollHeight;
  });
  const events=[];
  session.on("Tracing.dataCollected",({value})=>events.push(...value));
  await session.send("Tracing.start",{categories:"devtools.timeline",transferMode:"ReportEvents"});
  const before=await metrics();
  const result = await page.evaluate(async local=>{
    const view=document.querySelector("#root"),flow=view.firstChild;
    const next=()=>new Promise(requestAnimationFrame);
    const controller=fade.createStreamFadeController({env:window,
      cse:{schedule:fn=>requestAnimationFrame(fn), cancel:id=>cancelAnimationFrame(id)},
      studio:{blocked:()=>false,speed:()=>1},media:{matches:()=>false}});
    if (!controller.supported) throw Error("Custom Highlight API unavailable");
    const ink=node=>getComputedStyle(node,"::highlight(cs-fade-0)").color;
    const transparent="rgba(0, 0, 0, 0)";
    let last=performance.now();
    const gaps=[];
    for(let turn=0;turn<4;turn++){
      const root=document.createElement("article");
      root.className="_markdown";
      root.setAttribute("data-streaming","");
      root.innerHTML="<p>开始</p>";
      flow.append(root);
      view.setAttribute("data-claude-stream-phase","live");
      controller.syncRoot(root);
      if(ink(root.firstChild)!==transparent) throw Error("No active highlight");
      if(local && ink(flow.firstChild.firstChild)===transparent) throw Error("History inherits the fade");
      const text=root.firstChild.firstChild;
      for(let frame=0;frame<20;frame++){
        const oldValue=text.data;
        text.appendData("连续回复 text ");
        controller.ingest(root,[{type:"characterData",target:text,oldValue}]);
        view.scrollTop=view.scrollHeight;
        await next();
        const now=performance.now();
        gaps.push(now-last);
        last=now;
      }
      root.removeAttribute("data-streaming");
      view.removeAttribute("data-claude-stream-phase");
      controller.clearRoot(root);
      if(ink(root.firstChild)!==transparent) throw Error("Final highlight interrupted");
    }
    for(let i=0;i<24 && controller.snapshot().activeRoots;i++) await next();
    const snapshot=controller.snapshot();
    controller.dispose();
    return {active:snapshot.activeRoots,dropped:snapshot.stats.dropped,
      markers:document.querySelectorAll("[data-cs-fade-end]").length,
      p95Ms:+gaps.sort((a,b)=>a-b)[Math.ceil(gaps.length*.95)-1].toFixed(2)};
  },dir==="src");
  const after=await metrics();
  const finished=new Promise(resolve=>session.once("Tracing.tracingComplete",resolve));
  await session.send("Tracing.end");
  await finished;
  const paint=events.filter(event=>event.name==="Paint" && event.ph==="X");
  const ms=key=>+((after[key]-before[key])*1000).toFixed(2);
  console.log(dir,{...result,styleMs:ms("RecalcStyleDuration"),layoutMs:ms("LayoutDuration"),
    paintEvents:paint.length,paintEventMs:+(paint.reduce((sum,e)=>sum+e.dur,0)/1000).toFixed(2)});
  assert.equal(result.active,0);
  assert.equal(result.markers,0);
  assert.deepEqual(errors,[]);
  await page.close();
}
try {
  for(let i=0;i<Number(process.env.RENDER_RUNS||1);i++){
    if(process.argv[2]) await run(process.argv[2]);
    await run("src");
  }
} finally {await browser.close()}
