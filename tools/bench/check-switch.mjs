// CHROMIUM=/path/to/chrome node tools/bench/check-switch.mjs
import {chromium} from "playwright-core";
import {build,transform} from "esbuild";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {encodeCss,expandCss} from "../build/cssCodec.mjs";
const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{channel:"chrome"});
try {
  const page=await browser.newPage();
  const bundle=await build({stdin:{contents:`
      import common from "./src/engine/common.js";
      import initCse from "./src/engine/cse.js";
      import geometry from "./src/engine/geometry.js";
      import guard from "./src/engine/guard.js";
      import motion from "./src/engine/motion.js";
      import pose from "./src/engine/pose.js";
      import compositor from "./src/engine/compositor.js";
      import layers from "./src/engine/layers.js";
      import resources from "./src/engine/resources.js";
      import style from "./src/engine/style.js";
      const base=common();
      const animation=motion({suppressed:()=>false,policy(){}},base,pose(base),compositor(),layers());
      const cse=window.cse=initCse(geometry(),guard(),animation,resources(),style()).createCse(window);
      cse.start({},"quality");
      import css from "./src/css/index.js";import {installSwitchDrag} from "./src/features/capsule.js";window.sheet=css;window.stopDrag=installSwitchDrag({env:window,cse});`,resolveDir:process.cwd()},bundle:true,write:false,
    plugins:[{name:"switch-css",setup(api){api.onLoad({filter:/\.css$/},async({path})=>{
      const result=await transform(readFileSync(path,"utf8"),{loader:"css",minifyWhitespace:true,minifySyntax:true,charset:"utf8",legalComments:"inline"});
      return {loader:"text",contents:expandCss(encodeCss(result.code))};
    })}}]});
  await page.setContent(`<style>
    .ui_switch{position:relative;width:36px;height:20px;padding:2px;border:0}
    .ui_thumb{display:block;width:16px;height:16px;transition:transform 120ms ease}
    .ui_switch[aria-checked=true] .ui_thumb{transform:translateX(16px)}
    main{display:flex;gap:40px;padding:40px}
  </style><main id="root" class="csp-wrap">
    <button role="switch" aria-checked="false" class="csp-switch"></button>
    <button role="switch" aria-checked="false" class="ui_switch"><span class="ui_thumb"></span></button>
  </main>`);
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.addStyleTag({content:await page.evaluate(()=>window.sheet)});
  await page.evaluate(()=>{
    for(const b of document.querySelectorAll("button")) b.onclick=()=>b.ariaChecked=String(b.ariaChecked!=="true");
    window.thumb=b=>b.firstChild?getComputedStyle(b.firstChild):getComputedStyle(b,"::after");
  });
  for(const button of await page.locator("button").all()){
    const path=await button.evaluate(b=>{
      const pos=()=>parseFloat(thumb(b).translate);
      const sweep=()=>{
        const start=pos();b.click();pos();
        const anim=b.getAnimations({subtree:true}).find(a=>a.transitionProperty==="translate");
        if (!anim) throw Error("Missing transition: "+thumb(b).cssText+" "+thumb(b).transition);
        anim.pause();
        const values=[0,.18,.49,.81,1].map(t=>{anim.currentTime=t*anim.effect.getTiming().duration;return pos()});
        for (const a of b.getAnimations({subtree:true})) a.finish();
        return [start,...values];
      };
      return [sweep(),sweep()];
    });
    console.log(path);
    for(const [i,[start,first,mid,peak,settle,end]] of path.entries()){
      assert.equal(start,first);assert.equal(end,i?0:16);
      assert.ok(mid>4&&mid<12&&Math.abs(peak-end)>.5&&Math.abs(peak-end)<1.2&&Math.abs(settle-end)<.2);
    }
    const {x,y}=await button.boundingBox();
    await page.mouse.move(x+10,y+10);await page.mouse.down();
    await page.waitForTimeout(125);
    assert.ok(await button.evaluate(b=>new DOMMatrix(thumb(b).transform).a>1.1));
    await page.mouse.move(x+22,y+10);
    await page.evaluate(()=>new Promise(requestAnimationFrame));
    assert.equal(await button.evaluate(b=>thumb(b).translate),"12px");
    await page.mouse.up();
    assert.equal(await button.getAttribute("aria-checked"),"true");
    await button.press("Space");
    assert.equal(await button.getAttribute("aria-checked"),"false");
    await button.evaluate(b=>{b.click();b.click();for(const a of b.getAnimations({subtree:true}))a.finish()});
    await page.mouse.move(x+9,y+10);
    await page.mouse.down();
    await page.mouse.move(x+21,y+10);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(105);
    await page.mouse.up();
    assert.equal(await button.getAttribute("aria-checked"),"false","Escape must survive a delayed release");
    await button.evaluate(b=>Promise.all(b.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
    assert.equal(await button.evaluate(b=>parseFloat(thumb(b).translate)),0);
  }
  const measured=await page.evaluate(()=>{
    const b=document.querySelector("button");
    const send=(type,x)=>b.dispatchEvent(new PointerEvent(type,{pointerId:77,clientX:x,clientY:1,bubbles:true,isPrimary:true}));
    const count=()=>cse.snapshot().frameRequests.switches;
    const before=count();
    send("pointerdown",0);
    for(let i=0;i<100;i++) send("pointermove",4+i/10);
    const queued=cse.snapshot().pendingTasks;
    send("pointercancel",14);
    cse.setMode("performance");
    const limited=thumb(b).transitionDuration.split(",")[0];
    cse.setMode("quality");
    return [count()-before,queued,cse.snapshot().pendingTasks,b.style.getPropertyValue("--sw-x"),limited];
  });
  assert.deepEqual(measured,[1,1,0,"","0.235s"]);
  await page.evaluate(()=>document.documentElement.dataset.theme="dark");
  assert.ok(await page.locator("button").evaluateAll(bs=>bs.every(b=>getComputedStyle(b).backgroundImage.includes("gradient") && thumb(b).backgroundImage.includes("gradient"))));
  await page.evaluate(()=>document.documentElement.dataset.csMotion="off");
  assert.ok(await page.locator("button").evaluateAll(bs=>bs.every(b=>parseFloat(thumb(b).transitionDuration)===0)));
  await page.evaluate(()=>delete document.documentElement.dataset.csMotion);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.evaluate(()=>{document.documentElement.dir="rtl"; document.documentElement.dataset.claudeGradient="off"});
  for(const b of await page.locator("button").all()){
    await b.press("Space");
    assert.deepEqual(await b.evaluate(el=>[thumb(el).translate,thumb(el).backgroundImage,getComputedStyle(el).backgroundImage,thumb(el).transitionDuration]),["-16px","none","none","0s"]);
  }
  await page.emulateMedia({forcedColors:"active"});
  await page.evaluate(()=>{delete document.documentElement.dataset.claudeGradient;stopDrag()});
  assert.ok(await page.locator("button").evaluateAll(bs=>bs.every(b=>thumb(b).backgroundImage==="none"&&getComputedStyle(b).backgroundImage==="none")));
  await page.evaluate(()=>cse.stop());
} finally {await browser.close()}
