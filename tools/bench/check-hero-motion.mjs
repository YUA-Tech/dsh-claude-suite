import { chromium } from "playwright-core";
import { build } from "esbuild";
import assert from "node:assert/strict";
const browser=await chromium.launch(process.env.CHROMIUM ? {executablePath:process.env.CHROMIUM} : {channel:"chrome"});
try {
  const page = await browser.newPage();
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.setContent('<div class="_titleGroup"><span id="title">欢迎回来</span></div>');
  const bundle=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
    import init from "./src/features/heroTitleMotion.js";
    let refresh;
    window.controller = init()({env:window,studio:{
      speed:()=>1.5,blocked:()=>window.paused,subscribe(fn){refresh=fn;return()=>refresh=null;}
    }});
    window.block=value=>{window.paused=value;refresh?.()};
  `}});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const state=await page.evaluate(async()=>{
    const title=document.getElementById("title");
    controller.sync(title);
    const started=!!title.querySelector(".cs-title-char");
    await new Promise(r=>setTimeout(r,1100));
    const plain=()=>!title.childElementCount && !document.documentElement.hasAttribute("data-cs-title-motion");
    const finished=plain() && title.textContent==="欢迎回来";
    controller.sync(title);
    document.fonts.dispatchEvent(new Event("loadingdone"));
    const stable=plain();
    title.textContent="Hello";
    controller.sync(title);
    block(true);
    const paused=plain();
    block(false);
    const resumed=!!title.childElementCount;
    title.textContent="Updated by host";
    controller.sync(null);
    const detached=plain() && title.textContent==="Updated by host";
    controller.dispose();
    return {started,finished,stable,paused,resumed,detached,restored:!title.parentElement.style.animation};
  });
  console.log(state);
  for(const [name,ok] of Object.entries(state)) assert.ok(ok,name);
  assert.deepEqual(errors,[]);
} finally {await browser.close()}
