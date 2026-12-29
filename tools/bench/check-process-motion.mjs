import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch(process.env.CHROMIUM ? {executablePath:process.env.CHROMIUM} : { channel: process.argv[2] || "msedge" });
try {
  const page = await browser.newPage();
  await page.setContent(`<main>
    <div data-chat-turn="7"><button data-turn-process id="outer">Summary</button></div>
    <div data-chat-turn="7" data-step-process id="group" hidden="until-found">
      <button data-process-activity aria-controls="body" id="inner">Tools</button>
      <div data-step-process-body id="body" hidden="until-found"><div style="height:400px"></div></div>
    </div></main>`);
  await page.addScriptTag({content: readFileSync("src/features/stepFold.js","utf8").replaceAll("export function","function")});
  await page.addStyleTag({content:readFileSync("src/css/studio.css","utf8")});
  // The host ChatGroupSeat rule that spaces only visible, non-empty members.
  await page.addStyleTag({content:
    "[data-step-process-content]{display:flex;flex-direction:column}" +
    "[data-step-process-content]>*{flex-shrink:0}" +
    "[data-step-process-content]>:not([hidden]):not(:empty)~[data-chat-flow-key]:not([hidden]):not(:empty){margin-top:4px}"
  });
  const checks = await page.evaluate(async () => {
    let blocked = false, dispose;
    const outer = document.querySelector("#outer"), inner = document.querySelector("#inner");
    const group = document.querySelector("#group"), body = document.querySelector("#body");
    bindProcessMotion(document, {listen:(el,...args)=>el.addEventListener(...args),own:fn=>dispose=fn}, {blocked:()=>blocked});
    const wait = ms => new Promise(r => setTimeout(r,ms));
    for (const [btn,el] of [[outer,group],[inner,body]]) {
      btn.onclick = () => el.hidden ? el.removeAttribute("hidden") : el.setAttribute("hidden","until-found");
    }
    const samples = [];
    for (const [button,el] of [[outer,group],[inner,body],[inner,body],[outer,group]]) {
      const start = !!el.hidden;
      button.click();
      const frames = [];
      const deadline = performance.now() + 2000;
      do {
        await new Promise(requestAnimationFrame);
        const transform = getComputedStyle(el).transform;
        frames.push(transform === "none" ? 1 : new DOMMatrix(transform).m22);
        for (const job of el.getAnimations()) {
          if (job.effect.getKeyframes().some(k => "height" in k || "marginTop" in k))
            throw Error("layout animation");
        }
      } while (el.getAnimations().length && performance.now() < deadline);
      const end = el.offsetHeight;
      samples.push(!el.getAnimations().length && (start ? end > 0 : end === 0) &&
        frames.some(mid => mid > 0 && mid < 1));
    }
    outer.click();await wait(90);outer.click();await wait(400);
    samples.push(group.offsetHeight === 0 && group.getAttribute("hidden")==="until-found");
    blocked = true;outer.click();await wait(20);
    samples.push(!group.getAnimations().length && group.offsetHeight>0);
    const list = body.firstElementChild;
    list.setAttribute("data-step-process-content", "");
    list.innerHTML = '<div data-turn-process-member data-chat-flow-key style="height:8px">x</div>'.repeat(50);
    list.style.height = '';
    inner.click();
    blocked = false;
    outer.onclick = () => {
      for (const el of [group, body, ...list.children]) el.setAttribute("hidden","until-found");
    };
    outer.click();
    await new Promise(requestAnimationFrame);
    // 50 x 8px rows plus the host's 49 x 4px member gaps must survive the hold.
    samples.push(body.offsetHeight===596 && list.firstElementChild.offsetHeight===8);
    await wait(450);
    samples.push(!document.querySelector("[data-cs-fold-hold]") && !group.offsetHeight);
    group.removeAttribute("hidden");
    for (const child of list.children) child.removeAttribute("hidden");
    inner.click();await wait(60);dispose();
    samples.push(!body.getAnimations().length && body.offsetHeight===596);
    return samples;
  });
  assert.deepEqual(checks, Array(9).fill(true));
  console.log("Process disclosure: all 9 checks passed");

  // Opening a capped process body must leave its native scroll container usable
  // during the reveal; overflow:clip would reject the host scroll
  // controller's scrollTop writes and leave an expanded 思考过程 at the top.
  const scrollPage = await browser.newPage();
  await scrollPage.setContent(`<main>
    <div data-chat-turn="7" data-step-process id="group">
      <button data-process-activity aria-controls="body" id="inner">Tools</button>
      <div data-step-process-body id="body" hidden="until-found" style="max-height:120px;overflow-y:auto">
        <div data-step-process-content><div style="height:1200px"></div></div>
      </div>
    </div></main>`);
  await scrollPage.addScriptTag({content: readFileSync("src/features/stepFold.js","utf8").replaceAll("export function","function")});
  const scrollChecks = await scrollPage.evaluate(async () => {
    let dispose;
    const inner = document.querySelector("#inner"), body = document.querySelector("#body");
    bindProcessMotion(document, {listen:(el,...args)=>el.addEventListener(...args),own:fn=>dispose=fn}, {blocked:()=>false});
    inner.onclick = () => body.hidden ? body.removeAttribute("hidden") : body.setAttribute("hidden","until-found");
    inner.click();
    await new Promise(requestAnimationFrame);
    const overflowDuringOpen = getComputedStyle(body).overflow;
    body.scrollTop = body.scrollHeight;
    const topAfterFollow = body.scrollTop;
    await new Promise(r => setTimeout(r, 500));
    const floor = body.scrollHeight - body.clientHeight;
    const restingAtBottom = Math.abs(body.scrollTop - floor) <= 1;
    dispose();
    return [overflowDuringOpen !== "clip", topAfterFollow > 0, restingAtBottom];
  });
  assert.deepEqual(scrollChecks, [true, true, true]);
  console.log("Process disclosure scroll: all 3 checks passed");
} finally { await browser.close(); }
