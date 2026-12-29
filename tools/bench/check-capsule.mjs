import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch(process.env.CHROMIUM ? {executablePath:process.env.CHROMIUM} : { channel: process.argv[2] || "msedge" });
try {
  const page = await browser.newPage();
  const read = file => readFileSync("src/"+file,"utf8");
  await page.setContent('<main class="csp-wrap" style="width:556px;--claude-selection-fill:salmon"><div class="csp-tabs"></div><div class="csp-row csp-row-choice"><div class="csp-pills"></div></div></main>');
  await page.addStyleTag({content:read("css/capsule.css")+read("css/personaLayout.css")+read("css/motion.css")});
  await page.addScriptTag({content:read("features/capsule.js").replaceAll("export function","function")});
  await page.evaluate(()=>{
    document.documentElement.dataset.csMotion="on";
    for (const track of document.querySelectorAll(".csp-tabs,.csp-pills")) {
      const tabs=track.classList.contains("csp-tabs");
      for (const label of (tabs ? ["Appearance","Reading","Motion","Speed"] : ["Default","Serif","Sans","System","Easy"])) {
        const button=document.createElement("button");
        button.className=tabs?"csp-tab":"csp-pill";
        button.textContent=label;
        track.append(button);
        button.onclick=()=>{
          track.cleanup?.(null);
          track.querySelector(".is-on")?.classList.remove("is-on");
          button.classList.add("is-on");
          track.cleanup=capsuleRef();
          track.cleanup(track);
        };
      }
      track.firstChild.click();
    }
  });
  for (const selector of [".csp-tabs",".csp-pills"]) {
    const track=page.locator(selector);
    const arcs=await track.evaluate(group=>{
      const outer=getComputedStyle(group),inner=getComputedStyle(group,"::before");
      return [parseFloat(outer.borderTopLeftRadius)-parseFloat(inner.borderTopLeftRadius),
        parseFloat(outer.paddingTop),outer.borderTopWidth,outer.boxShadow.includes("0px 0px 0px 1px")];
    });
    assert.deepEqual(arcs,[arcs[1],arcs[1],"0px",false]);
    const sample=()=>track.evaluate(group=>{
      const css=getComputedStyle(group,"::before");
      const button=group.querySelector(".is-on");
      return [...css.translate.split(" ").map(parseFloat),parseFloat(css.width),button.offsetLeft,button.offsetTop,button.offsetWidth];
    });
    const aligned=([x,y,w,left,top,width])=>assert.deepEqual([x,y,w],[left,top,width]);
    aligned(await sample());
    await track.evaluate(group=>{group.lastChild.click();return getComputedStyle(group,"::before").translate});
    await track.evaluate(group=>group.getAnimations({subtree:true})[0].ready.then(()=>true));
    await track.evaluate(async group=>{
      await new Promise(requestAnimationFrame);
      for(const anim of group.getAnimations({subtree:true})){
        anim.pause();
        anim.currentTime=anim.effect.getTiming().duration*.26;
      }
    });
    const [x,,,target]=await sample();
    const stretch=await track.evaluate(group=>getComputedStyle(group,"::before").scale);
    assert.ok(parseFloat(stretch)>1, selector+" stretch "+stretch);
    await track.evaluate(group=>group.getAnimations({subtree:true}).forEach(anim=>anim.play()));
    assert.ok(x>6 && x<target,selector+" must glide");
    await track.evaluate(group=>group.children[1].click());
    await page.waitForTimeout(550);
    aligned(await sample());
    await page.locator("main").evaluate(el=>el.style.width="250px");
    await page.waitForTimeout(100);
    aligned(await sample());
    await page.emulateMedia({reducedMotion:"reduce"});
    await track.evaluate(group=>{group.lastChild.click();return getComputedStyle(group,"::before").translate});
    aligned(await sample());
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.locator("main").evaluate(el=>el.style.width="556px");
    await page.waitForTimeout(100);
    aligned(await sample());
    console.log(selector,"PASS",x,target);
  }

  await page.addStyleTag({content:read("css/usage.css")});
  await page.evaluate(()=>{
    const group=document.createElement("div");
    group.className="csb-usage-tabs";
    group.style.cssText="width:120px;--usage-motion:1";
    const thumb=document.createElement("span");
    thumb.className="csb-usage-thumb";
    group.append(thumb);
    document.body.append(group);
    thumb.addEventListener("transitionrun",springCapsule);
    thumb.getBoundingClientRect();
    group.style.setProperty("--usage-tab-index","2");
  });
  const results=await page.locator(".csb-usage-thumb").evaluate(async thumb=>{
    const group=thumb.parentElement;
    const scale=()=>parseFloat(getComputedStyle(thumb).scale)||1;
    const samples=[];
    await thumb.getAnimations()[0].ready;
    for(const index of [2,0,1,0]){
      group.style.setProperty("--usage-tab-index",String(index));
      const start=performance.now();
      do {
        await new Promise(requestAnimationFrame);
        samples.push(scale());
        const box=thumb.getBoundingClientRect(),outer=group.getBoundingClientRect();
        if(box.left<outer.left-.5||box.right>outer.right+.5)throw Error("thumb escaped");
      }while(performance.now()-start<(index===2?520:145))
    }
    await new Promise(resolve=>setTimeout(resolve,550));
    return [Math.max(...samples),Math.min(...samples),scale(),getComputedStyle(thumb).translate];
  });
  assert.ok(results[0]>1.04 && results[1]<.99 && results[2]===1);
  console.log("heat PASS",results);
} finally {await browser.close()}
