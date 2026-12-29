import {chromium} from "playwright-core";
import {build} from "esbuild";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const browser=await chromium.launch(process.env.CHROMIUM ? {executablePath:process.env.CHROMIUM} : {channel:"chrome"});
try {
  const bundle=await build({entryPoints:["src/css/index.js"],loader:{".css":"text"},bundle:true,write:false,globalName:"theme"});
  const page=await browser.newPage({viewport:{width:960,height:960}});
  await page.setContent('<main id="root"><section data-composer-card><div data-composer-input contenteditable></div></section><div class="csb-search"><input></div><button class="csu-chip">Action</button><button class="cs-stream-follow">Follow</button><aside class="csb-usage">Usage</aside><aside class="csb-usage is-mini">Mini</aside><div class="csb-menu">Menu</div><div class="csb-session-info">Info</div><div class="csu-prompts">Prompts</div><div data-context-menu>Context</div><div data-shortcut-modal="settings">Settings</div><article>History</article></main>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.addStyleTag({content:readFileSync("src/css/usage.css","utf8")+readFileSync("src/css/usageEntrance.css","utf8")+await page.evaluate(()=>theme.default)});
  const fixture=await page.addStyleTag({content:'#root>*{position:relative!important;inset:auto!important;transform:none!important;display:block!important;min-height:30px;margin:15px;transition:none!important}'});
  const inspect=el=>{
    const style=getComputedStyle(el);
    const shadows=style.boxShadow.replace(/rgba?\([^)]+\)/g,"").split(",");
    return {gradient:style.backgroundImage.includes("linear-gradient"),shadow:shadows.length,
      soft:shadows.every(s=>parseFloat(s.trim().split(/\s+/)[2])>0),
      border:style.borderWidth,outline:style.outlineWidth};
  };
  for(const dark of [false,true]){
    await page.evaluate(v=>{document.documentElement.dataset.theme=v?"dark":"light";document.body.toggleAttribute("data-ds-dark-theme",v)},dark);
    for(const node of await page.locator("#root>:not(article)").all()){
      for(const hover of [false,true]){
        if(hover) await node.hover({force:true,timeout:2000});
        else await page.mouse.move(0,0);
        const result=await node.evaluate(inspect);
        if (hover && await node.evaluate(el=>el.matches("[data-composer-card],.csb-search,.csu-chip,.cs-stream-follow,.csb-usage"))) {
          const shadow=await node.evaluate(el=>getComputedStyle(el).boxShadow);
          assert.ok(shadow.includes(dark?"247, 159, 112":"194, 99, 59"),shadow);
        }
        assert.deepEqual(result,{gradient:true,shadow:await node.evaluate(el=>el.matches(".csu-chip,.csb-search,.cs-stream-follow,.is-mini")?3:4),soft:true,border:"0px",outline:"0px"},await node.evaluate(n=>n.className||"composer"));
      }
    }
    await page.mouse.move(0,0);
    const card = page.locator("[data-composer-card]");
    const field = page.locator("[data-composer-input]");
    const chip = page.locator(".csu-chip");
    const usage = page.locator(".csb-usage:not(.is-mini)");
    const shadowOf = node=>node.evaluate(el=>getComputedStyle(el).boxShadow);
    const rest = await shadowOf(card);
    assert.ok(rest.includes("rgba(0, 0, 0, 0)"),rest);
    await field.focus();
    const focused = await shadowOf(card);
    assert.ok(focused.includes("0.32)") && focused!==rest,focused);
    assert.equal((await card.evaluate(inspect)).shadow,4);
    assert.equal(await shadowOf(field),"none");
    await field.blur();
    assert.equal(await shadowOf(card),rest);
    await usage.evaluate(el=>el.classList.add("is-pinned"));
    await chip.evaluate(el=>el.setAttribute("aria-expanded","true"));
    for (const node of [usage,chip,page.locator(".csb-menu"),page.locator("[data-context-menu]"),page.locator("[data-shortcut-modal]")]) {
      const base=await shadowOf(node);
      const accent=dark?"247, 159, 112":"194, 99, 59";
      assert.ok(!base.includes(accent),base);
      await node.hover({force:true});
      assert.ok((await shadowOf(node)).includes(accent),await shadowOf(node));
      await page.mouse.move(0,0);
      assert.equal(await shadowOf(node),base);
    }
    await usage.evaluate(el=>el.classList.remove("is-pinned"));
    await chip.evaluate(el=>el.removeAttribute("aria-expanded"));
    assert.equal((await page.locator("article").evaluate(inspect)).gradient,false);
    await page.locator(".csu-chip").focus();
    assert.equal((await page.locator(".csu-chip").evaluate(inspect)).shadow,3);
    await page.locator(".csu-chip").blur();
  }
  await fixture.evaluate(el=>el.textContent=el.textContent.replace("transition:none!important",""));
  const usage=page.locator(".csb-usage:not(.is-mini)");
  await usage.evaluate(el=>{
    el.innerHTML='<div class="csb-usage-heat"></div>';
    el.dataset.claudeCascade="first waiting";
  });
  for(const key of ["data-cs-paused","data-cs-motion","data-cs-disabled"]){
    const stopped=await usage.evaluate((el,key)=>{
      const root=document.documentElement;
      root.setAttribute(key,key==="data-cs-disabled"?"home":"off");
      const s=getComputedStyle(el);
      const result=[s.opacity,s.translate,s.clipPath];
      root.removeAttribute(key);
      return result;
    },key);
    assert.deepEqual(stopped,["1","none","none"]);
  }
  await usage.evaluate(el=>{
    el.dataset.claudeCascade="first";
    el.getAnimations({subtree:true}).forEach(a=>a.finish());
  });
  for(const node of [usage,page.locator(".csb-menu"),page.locator(".csu-prompts")]){
    const shadow=el=>getComputedStyle(el).boxShadow;
    const rest=await node.evaluate(shadow);
    await node.hover();
    const hover=await node.evaluate(el=>({
      animated:el.getAnimations().some(a=>a.transitionProperty==="box-shadow"),
      shadow:getComputedStyle(el).boxShadow
    }));
    assert.equal(hover.animated,false);
    assert.notEqual(hover.shadow,rest);
    await page.mouse.move(0,0);
    await node.evaluate(el=>Promise.all(el.getAnimations().filter(a=>a.transitionProperty==="box-shadow").map(a=>a.finished)));
    assert.equal(await node.evaluate(shadow),rest);
  }
  // A policy change can land between the waiting frame and the entrance.
  const snapshot=await page.evaluate(()=>{
    const root=document.documentElement;
    const pane=document.createElement("section");
    pane.innerHTML='<div class="_composerHero"><div class="_heroWorkspaceRow">Workspace</div><div data-composer-card></div><div class="csu-chips"><button class="csu-chip">Action</button></div></div>';
    document.querySelector("#root").append(pane);
    pane.dataset.claudeCascade="first waiting";
    const chip=pane.querySelector("button"), composer=pane.querySelector("[data-composer-card]");
    const results={};
    const input=document.createElement("textarea");
    composer.append(input);
    input.focus({preventScroll:true});
    results.keyboard=document.activeElement===input && getComputedStyle(composer).clipPath==="none";
    chip.focus();
    results.focus=getComputedStyle(chip).opacity;
    chip.blur();
    pane.setAttribute("data-claude-input-ready","");
    results.ready=[composer,pane.querySelector("._heroWorkspaceRow")].map(el=>getComputedStyle(el).opacity);
    pane.removeAttribute("data-claude-input-ready");
    for(const policy of ["quiet","off"]){
      root.dataset.claudeCseMotionPolicy=policy;
      results[policy]=[composer,chip].map(el=>getComputedStyle(el).opacity);
    }
    delete root.dataset.claudeCseMotionPolicy;
    pane.dataset.claudeCascade="first";
    results.properties=getComputedStyle(chip).transitionProperty;
    pane.remove();
    return results;
  });
  assert.deepEqual(snapshot,{keyboard:true,focus:"1",ready:["1","1"],quiet:["1","1"],off:["1","1"],properties:"transform"});
  await page.emulateMedia({forcedColors:"active"});
  assert.equal((await page.locator(".csu-chip").evaluate(inspect)).gradient,false);
  const touch=await browser.newPage({hasTouch:true,viewport:{width:900,height:800}});
  await touch.setContent(`<main id="root"><section class="_composerHero"><div class="csu-chips">
    <div class="csu-chip-row"><button class="csu-chip"><span>${"LongLabel".repeat(9)}</span></button></div>
    <aside class="csu-prompts"><button class="csu-prompt"><span class="csu-prompt-text">${"无空格".repeat(30)}</span></button></aside>
    </div></section><div data-streaming data-cs-tail-mask><p>Streaming</p></div><button class="cs-stream-follow"><i class="cs-stream-follow-dot"></i></button></main>`);
  await touch.addStyleTag({content:await page.evaluate(()=>theme.default)});
  for(const width of [240,320,420,640]){
    const metrics=await touch.evaluate(width=>{
      const hero=document.querySelector("section"),chip=document.querySelector(".csu-chip"),panel=document.querySelector("aside");
      hero.style.width=width+"px";
      return [hero.scrollWidth<=width,panel.scrollWidth<=panel.clientWidth,chip.offsetHeight>=44,getComputedStyle(chip).paddingLeft,getComputedStyle(chip.parentNode).rowGap];
    },width);
    assert.deepEqual(metrics,[true,true,true,width<=420?"9px":"13px",width<=420?"6px":"8px"]);
  }
  const policies=await touch.evaluate(()=>{
    const read=selector=>getComputedStyle(document.querySelector(selector));
    const mask=read("p").maskImage;
    document.documentElement.dataset.claudeCseMotionPolicy="limited";
    const limited=[read("p").maskImage,read(".csu-chip").transitionProperty.includes("box-shadow")];
    document.documentElement.dataset.claudeCseMotionPolicy="quiet";
    return [mask!=="none",...limited,read(".cs-stream-follow-dot").animationName,read(".csu-prompts").animationName];
  });
  assert.deepEqual(policies,[true,"none",false,"none","none"]);
  console.log("Material, motion, touch and narrow container checks passed");
} finally {await browser.close()}
