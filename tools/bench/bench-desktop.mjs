// A renderer fixture with a visible, unfocused window. No DSH, IPC or GPU emulation.
import {chromium} from "playwright-core";
import {build} from "esbuild";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import assert from "node:assert/strict";

const browser = await chromium.launch(process.env.CHROMIUM ?
  {executablePath:process.env.CHROMIUM} : {channel:"msedge"});
async function run(dir) {
  const page = await browser.newPage({viewport:{width:1200,height:820}});
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const client = await page.context().newCDPSession(page);
  await client.send("Performance.enable");
  const measure = async () => Object.fromEntries((await client.send("Performance.getMetrics")).metrics.map(x=>[x.name,x.value]));
  await page.setContent(`<main style="height:600px;overflow:auto">
   <div id="history"></div>
   <article data-chat-flow-kind="assistant-step" data-chat-group-part="response" data-claude-tail="live"></article>
   <div data-chat-turn="1" data-step-process>
    <button id="flip" data-process-activity aria-controls="rows">Tools</button>
    <div data-step-process-body hidden="until-found" id="rows"><div style="height:360px"></div></div>
   </div></main>`);
  await page.addStyleTag({content:readFileSync(resolve(dir,"css/studio.css"),"utf8")});
  const names = ["common","pose","compositor","layers","motion","resources","style","geometry","guard","cse"];
  const payload = await build({bundle:true,write:false,stdin:{resolveDir:resolve(dir),contents:
    names.map(n=>'import '+n+' from "./engine/'+n+'.js";').join("\n")+`
    import thinking from "./features/thinking.js";
    import {bindProcessMotion} from "./features/stepFold.js";
    const listeners=new Set();
    let quiet=false;
    const studio={blocked:()=>quiet, suppressed:()=>false, speed:()=>1, force:()=>1, disabled:()=>false,
      subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
      policy(p){quiet=p==="quiet";for (const fn of listeners) fn()}};
    const core=common(), poses=pose(core);
    const api=cse(geometry(),guard(),motion(studio,core,poses,compositor(),layers()),resources(),style());
    const engine=api.createCse(window);
    window.clean=engine.start({},"auto");
    window.read=engine.snapshot;
    thinking(poses,api,{})({env:window,cse:engine,studio});
    bindProcessMotion(document,engine.resources.scope(),studio,engine);
    `}});
  await page.evaluate(()=>{
    document.querySelector("#history").innerHTML="<div>历史消息 · history</div>".repeat(1000);
    document.querySelector("#flip").onclick=()=>{
      const el=document.querySelector("#rows");
      el.hidden ? el.removeAttribute("hidden") : el.setAttribute("hidden","until-found");
    };
    window.busy=[];
    new PerformanceObserver(entries=>busy.push(...entries.getEntries().map(e=>e.startTime))).observe({type:"longtask"});
  });
  await page.addScriptTag({content:payload.outputFiles[0].text});
  await page.waitForTimeout(250);
  const stream=await page.evaluate(async ()=>{
    const text=document.createTextNode(""), scroller=document.querySelector("main");
    document.querySelector("article").append(text);
    const gaps=[];
    let last=await new Promise(requestAnimationFrame), start=last;
    for(let i=0;i<100;i++){
      text.appendData("一段回复 text ");
      scroller.scrollTo(0,scroller.scrollHeight);
      const now=await new Promise(requestAnimationFrame);
      gaps.push(now-last);
      last=now;
    }
    await new Promise(r=>setTimeout(r,70));
    return {fps:+(100000/(last-start)).toFixed(1),p95:+gaps.sort((a,b)=>a-b)[94].toFixed(2),
      longTasks:busy.filter(t=>t>=start && t<=last).length};
  });
  // Isolate fold layouts from the live SVG indicator's geometry changes.
  await page.evaluate(()=>document.querySelector("article").removeAttribute("data-claude-tail"));
  await page.waitForTimeout(150);
  const initial=await measure();
  for(let i=0;i<4;i++){
    await page.evaluate(()=>document.querySelector("#flip").click());
    await page.waitForTimeout(400);
  }
  const folded=await measure();
  await page.evaluate(()=>document.querySelector("article").setAttribute("data-claude-tail","live"));
  await page.waitForTimeout(180);
  const blur=await page.evaluate(()=>{dispatchEvent(new Event("blur"));return read().frames});
  await page.waitForTimeout(100);
  const before=await measure();
  await page.waitForTimeout(2000);
  const after=await measure();
  const sleepFrames=await page.evaluate(()=>read().frames)-blur;
  const out={dir,...stream,foldLayouts:folded.LayoutCount-initial.LayoutCount,sleepFrames,
    taskMs:+((after.TaskDuration-before.TaskDuration)*1000).toFixed(2),
    taskSharePct:+(100*(after.TaskDuration-before.TaskDuration)/(after.Timestamp-before.Timestamp)).toFixed(3)};
  console.log(JSON.stringify(out));
  await page.evaluate(()=>dispatchEvent(new Event("focus")));
  await page.waitForTimeout(250);
  const end=await page.evaluate(()=>{
    const snap=read(); clean();
    return {resumed:snap.frames,errors:snap.taskErrors,pending:read().pendingTasks,
      remaining:document.querySelectorAll(".cs-thinking,[data-cs-fold-hold]").length};
  });
  assert.equal(end.errors+end.pending+end.remaining,0);
  assert.ok(end.resumed>blur+sleepFrames);
  if(dir==="src") assert.equal(sleepFrames,0);
  assert.deepEqual(errors,[]);
  await page.close();
}
try {
  console.log(browser.version());
  for(let i=0;i<Number(process.env.RUNS||1);i++){
    const dirs=process.argv[2]?[process.argv[2],"src"]:["src"];
    for(const dir of i%2?dirs.reverse():dirs) await run(dir);
  }
} finally {await browser.close()}
