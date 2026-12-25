import test from 'node:test';
import assert from 'node:assert/strict';
import geometry from '../../src/engine/geometry.js';
import guard from '../../src/engine/guard.js';
import style from '../../src/engine/style.js';
import resources from '../../src/engine/resources.js';
import common from '../../src/engine/common.js';
import selectors from '../../src/engine/selectors.js';
import initPose from '../../src/engine/pose.js';
import initCse from '../../src/engine/cse.js';
import initBus from '../../src/engine/domBus.js';
import initEffort from '../../src/features/effort.js';
import initStudio from '../../src/features/createStudio.js';
import initNumbers from '../../src/usage/numbers.js';
const pose=initPose(common()),studio=initStudio()(),sel=selectors(common());
function core(){
 let frame;
 const env={performance,console,document:{body:{}},requestAnimationFrame(f){frame=f;return 1},cancelAnimationFrame(){frame=null}};
 const api=initCse(geometry(),guard(),{createMotionCore:()=>({start(){},stop(){},modeChanged(){},sampleFrame(){},snapshot(){}})},resources(),style());
 const cse=api.createCse(env);cse.start({},'quality');
 return {env,api,cse,run(t){const f=frame;frame=null;f(t)}};
}
test('exact frame interval quartile through jitter, duplicates, dropped frames and restart',()=>{
 const {env,cse,run}=core();
 for(let round=0;round<2;round++){
  let time=0,history=[];cse.schedule(()=>{});run(time);
  for(let i=0;i<2000;i++){
   const prev=time;time+=i%5?5+(i*73%132)/7:16.67;
   env.document.visibilityState=i%13?'visible':'hidden';
   cse.schedule(()=>{});run(time);
   if(time-prev>=5&&time-prev<=25&&i%13)history.push(time-prev);
   if(history.length>16)history.shift();
   const expected=history.length<5?1000/60:history.slice().sort((a,b)=>a-b)[history.length>>2];
   assert.equal(cse.snapshot().frameIntervalMs,+expected.toFixed(2));
  }
  cse.stop();cse.start({},'auto');
 }
 cse.stop();
});
test('lazy geometry cache shared across measure and rect, invalidated on write',()=>{
 const g=geometry().createGeometryCore(()=>true);let n=0;
 const el={getBoundingClientRect:()=>({width:++n}),scrollTop:8};
 g.beginFrame();g.measure(rect=>assert.equal(rect(el),g.rect(el)));
 assert.equal(g.scroll(el),g.scroll(el));g.invalidate();
 assert.equal(g.rect(el).width,2);g.endFrame();
 assert.equal(g.snapshot().scrollHits,1);
});
test('text dispatch ignores chat, ghosts and detached nodes and observes inert',()=>{
 const {api,cse,env}=core();let deliver,config,count=0;
 env.MutationObserver=class{constructor(fn){deliver=fn}observe(el,o){config=o}disconnect(){}};
 const bus=initBus(api,sel).createDomBus(env,cse);
 const off=bus.subscribe(r=>!bus.recordClosest(r,sel.CHAT_FLOW_SELECTOR),rs=>count+=rs.length,'characterData');
 assert(config.attributeFilter.includes('inert'));
 for(const mode of ['quality','off']){
  cse.setMode(mode);
  deliver([null,sel.CHAT_FLOW_SELECTOR,sel.GHOST_SELECTOR,'ok'].map(match=>({type:'characterData',target:{nodeType:3,parentElement:match&&{closest:q=>q===match?{}:null}}})));
 }
 assert.equal(count,2);off();cse.stop();
});
function fixture(mode="direct"){
 let time=0,seq=0,paint=0,resize,blocked=false;
 const frames=new Map(),timers=new Map(),animations=[];
 class El {
  constructor(){this.attrs=new Map();this.children=[];this.childNodes=this.children;this.isConnected=true;this.clientWidth=316;this.listeners=new Map();
   this.classList={toggle(){},add(){},remove(){}};
   this.style={setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}};
  }
  addEventListener(k,f){this.listeners.set(k,f)}removeEventListener(k){this.listeners.delete(k)}
  fire(type,x){this.listeners.get(type)?.({type,button:0,isPrimary:true,pointerId:2,clientX:x,stopPropagation(){}})}
  setPointerCapture(){}hasPointerCapture(){return true}releasePointerCapture(){}
  append(...kids){for(const el of kids){el.parentElement=this;this.children.push(el)}}
  appendChild(el){this.append(el)}insertBefore(el){el.parentElement=this;this.children.unshift(el)}
  getAttribute(k){return this.attrs.get(k)??null}setAttribute(k,v){this.attrs.set(k,String(v))}
  hasAttribute(k){return this.attrs.has(k)}removeAttribute(k){this.attrs.delete(k)}
  closest(q){return this===panel&&q.includes('model-anchor')?panel:null}
  matches(){return false}querySelectorAll(q){return q.startsWith('button')?buttons:[]}
  getBoundingClientRect(){return {width:this.clientWidth,left:0}}
  getContext(){return {clearRect(){paint++},fillRect(){}}}
  remove(){this.isConnected=false} animate(){}
 }
 const panel=new El(),buttons=['Low','Medium','High','Max'].map(textContent=>Object.assign(new El(),{textContent}));
 const commits=[];
 panel.append(...buttons);buttons[0].setAttribute('aria-checked','true');
 const doc=Object.assign(new El(),{visibilityState:'visible',documentElement:new El(),body:new El(),querySelectorAll:()=>[panel],createElement:()=>Object.assign(new El(),{ownerDocument:doc})});
 const env=Object.assign(new El(),{document:doc,performance:{now:()=>time},requestAnimationFrame(){},ResizeObserver:class{constructor(fn){resize=fn}observe(){}disconnect(){}},
  setTimeout(fn,ms){timers.set(++seq,{fn,at:time+ms});return seq},clearTimeout:id=>timers.delete(id)});
 const motion={allowDecoration:()=>!blocked,poseTransition:pose.makePoseTrack,animate(el,keys,timing){const a={el,keys,timing,cancel(){this.cancelled=true}};animations.push(a);return a}};
 const cse={motion,resources:resources().createResourceCore(),schedule(fn){frames.set(++seq,fn);return seq},cancel:id=>frames.delete(id)};
 const sub={subscribe:()=>()=>{}};
 const effort=initEffort(studio,common(),pose,{MUTATION_ATTR:2,MUTATION_CHILD:1},sel);
 const nativeClicks=[];
 const levels=buttons.map(b=>({id:b.textContent.toLowerCase(),name:b.textContent}));
 const directory={
   store:{getSnapshot:()=>({current:{provider:'p',model:'m'},groups:[{id:'p',models:[{id:'m',reasoning:{efforts:levels}}]}]})},
   select(selection){
     assert.equal(selection.provider,'p');assert.equal(selection.model,'m');
     if(mode==='failure')return {ok:false};
     const idx=levels.findIndex(l=>l.id===selection.reasoningEffort);
     commits.push(idx);
     buttons.forEach((item,i)=>item.setAttribute('aria-checked',String(i===idx)));
     return {ok:true};
   }
 };
 for(const [i,btn] of buttons.entries())btn.click=()=>nativeClicks.push(i);
 panel.id='picker-menu';
 const trigger={getAttribute:()=>panel.id,closest:()=>({getAttribute:()=>'session-a'})};
 doc.querySelectorAll=q=>q==='button[aria-controls]'?[trigger]:[panel];
 const host=mode==='legacy'?null:{get:key=>key==='sessions'?{subagentAddress:()=>undefined}:{directoryFor(id){assert.equal(id,'session-a');return directory}}};
 const stop=effort.installClaudeEffortSlider({host,env,cse,media:{...sub,matches:()=>blocked},domBus:sub,prefsStore:{...sub,get:()=>({})}});
 const track=panel.children[0].children[2],knob=track.children[1],fill=track.children[0].children[0];
 function advance(ms){
  const end=time+ms;
  for(const [id,timer] of timers)if(timer.at<=end){timers.delete(id);time=timer.at;timer.fn()}
  time=end;
  for(const [id,fn] of [...frames])if(frames.delete(id))fn(time);
 }
 resize();advance(17);
 return {nativeClicks,commits,track,knob,fill,doc,stop,advance,animations,frames,timers,resize,paint:()=>paint,reduce(){blocked=true}};
}
for(const hz of [60,120,144,240])test('drag settles while held, no stale velocity at '+hz+' Hz',()=>{
 const f=fixture(),t=f.track;
 t.fire('pointerdown',8);
 for(let i=1;i<=Math.round(hz/6);i++){t.fire('pointermove',8+i*1000/hz);f.advance(1000/hz)}
 const stretch=Number(f.knob.style['--cs-stretch']);
 assert(stretch>.061&&stretch<.068,String(stretch));
 f.advance(65);assert.equal(f.knob.style['--cs-stretch'],undefined);
 t.fire('pointerup',8+Math.round(hz/6)*1000/hz);
 assert.equal(t.getAttribute('aria-valuenow'),'2');
 const land=f.animations.find(a=>a.timing.id==='cs-effort-land');
 assert.equal(land.keys[0].scale,'1.08 1.08');assert.equal(land.keys.at(-1).scale,'1');
 f.stop();assert.equal(f.timers.size+f.frames.size,0);
});
test('reverse before paint, release and resize keep knob and fill in phase',()=>{
 const f=fixture(),t=f.track;
 t.fire('pointerdown',8);t.fire('pointermove',225);f.advance(16);
 t.clientWidth=376;f.resize();t.fire('pointermove',140);t.fire('pointerup',150);
 assert.equal(t.getAttribute('aria-valuenow'),'1');
 const snap=f.animations.find(a=>a.timing.id==='claude-effort-knob-snap');
 const fill=f.animations.find(a=>a.timing.id==='claude-effort-fill-snap');
 assert.equal(snap.keys.length,fill.keys.length);
 for(let i=0;i<snap.keys.length;i++){
  const x=parseFloat(snap.keys[i].translate);
  assert(x>=0&&x<=360);assert.equal(fill.keys[i].transform,'translateX(calc('+(8+x).toFixed(2)+'px - 100%))');
 }
 assert.equal(snap.keys.at(-1).translate,'120.00px 0px');f.stop();
});
test('matrix keeps animating past 6.5 seconds while visible, pauses when hidden, and resumes on return',async()=>{
 const f=fixture();f.track.fire('pointerdown',8);f.track.fire('pointermove',308);f.track.fire('pointerup',308);await Promise.resolve();
 for(let i=0;i<1100;i++)f.advance(1000/144);
 const painted=f.paint();
 assert(painted>215&&painted<250,String(painted));
 assert.ok(f.frames.size+f.timers.size>0,'matrix stays active while popover is visible');
 f.doc.visibilityState='hidden';
 f.doc.listeners.get('visibilitychange')?.();
 assert.equal(f.frames.size+f.timers.size,0,'hiding tab stops matrix scheduling immediately');
 f.doc.visibilityState='visible';
 f.doc.listeners.get('visibilitychange')?.();
 assert.ok(f.frames.size+f.timers.size>0,'returning to foreground resumes matrix');
 const before=f.paint();
 for(let i=0;i<30;i++)f.advance(1000/144);
 assert.ok(f.paint()>before,'matrix paints new frames after resuming');
 f.stop();assert.equal(f.frames.size+f.timers.size,0);
});
test('reduced motion cancels elastic effects and restores selection on pointercancel',()=>{
 const f=fixture();f.reduce();f.track.fire('pointerdown',8);f.track.fire('pointermove',208);f.advance(20);
 f.track.fire('pointercancel',208);assert.equal(f.track.getAttribute('aria-valuenow'),'0');
 assert.equal(f.animations.length,0);assert.equal(f.timers.size,0);f.stop();
});

test('six digit carry has distinct delays, identical active values schedule no work',()=>{
 const jobs=[],runs=[];
 function element(){
  return {ownerDocument:{createElement:element},attrs:new Map(),classList:{contains:()=>false,add(){},remove(){}},
   isConnected:true,animate(){},children:[],get firstChild(){return this.children[0]},
   setAttribute(k,v){this.attrs.set(k,v)},getAttribute(k){return this.attrs.get(k)},removeAttribute(k){this.attrs.delete(k)},
   replaceChildren(...kids){this.children=kids}};
 }
 const el=element(),cse={schedulePipeline(read,_,write){jobs.push(()=>write(read()));return jobs.length},cancel(){}};
 const roll=initNumbers(studio,pose).createUsageNumberRoll({allowDecoration:()=>true,animate(e,f,k){runs.push(k);return {cancel(){},finished:new Promise(()=>{})}}},()=>1,cse,studio,pose);
 const update=n=>roll.update(el,n,String(n),0,true,'tokens');
 update(199999);update(200000);jobs.shift()();
 assert.deepEqual(runs.map(a=>a.delay),[160,128,96,64,32,0]);assert(runs.every(a=>a.duration===660));
 for(let i=0;i<1000;i++)update(200000);
 assert.equal(jobs.length,0);roll.stop();assert.equal(el.textContent,'200000');
});
import thinking from '../../src/features/thinking.js';
test('RunningStatus swaps its label in place, preserves clock identity and releases old ownership',()=>{
 let callback,nowLabel,id=0;
 const tasks=new Map(),values=[];
 function el(){
  const attrs=new Map();
  return {isConnected:true,children:[],get firstChild(){return this.children[0]},
    appendChild(x){this.children.push(x);x.parentElement=this;x.isConnected=true},
    setAttribute(k,v){attrs.set(k,v)},getAttribute(k){return attrs.get(k)??null},removeAttribute(k){attrs.delete(k)},
    remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(x=>x!==this);this.parentElement=null;this.isConnected=false},
    querySelector(q){return this.children.find(x=>'.'+x.className===q)},closest:()=>null,matches:()=>false};
 }
 const host=el(),seat=el(),icon=el();host.appendChild(seat);seat.appendChild(icon);
 host.setAttribute('data-chat-running','true');host.matches=q=>q==='[data-chat-running]';
 host.querySelector=q=>q.includes('_runningIcon')?icon:null;seat.matches=()=>true;
 const orig=seat.querySelector.bind(seat);seat.querySelector=q=>q.startsWith(':scope')?nowLabel:orig(q);
 function label(str){
   const out=el(),text=el();text.setAttribute('data-shimmer-text',str);
   const find=out.querySelector.bind(out);
   out.querySelector=q=>q==='[data-shimmer-text]'?text:find(q);
   out.closest=()=>host;seat.appendChild(out);return out;
 }
 nowLabel=label('10 s');const first=nowLabel;
 const doc={createElement:el,createElementNS:el,documentElement:el(),querySelector(){},querySelectorAll:()=>[host]};
 const cse={motion:{},schedule(fn){tasks.set(++id,fn);return id},cancel:n=>tasks.delete(n)};
 const dispose=thinking(pose,{}, {createUsageNumberRoll:()=>({stop(){},update(node,n,t){values.push([node,n,t]);if(!node.firstChild)node.appendChild(el())}})})({
   env:{document:doc,requestAnimationFrame(){},cancelAnimationFrame(){}},cse,studio,
   domBus:{subscribe(_,cb){callback=cb;return ()=>{}}}});
 first.remove();nowLabel=label('1 分 02 秒');
 callback([{attributeName:'data-shimmer',type:'attributes',target:nowLabel}]);
 const fn=tasks.get(id);tasks.delete(id);fn();
 assert.equal(values.length,2);assert.equal(values[0][0],values[1][0]);assert.equal(values[1][1],62);
 assert.equal(first.getAttribute('data-cs-has-clock'),null);assert.equal(nowLabel.getAttribute('data-cs-has-clock'),'1');
 dispose();assert.equal(tasks.size,0);assert.equal(nowLabel.getAttribute('data-cs-has-clock'),null);
});

test('pointer release commits a drag once and cancellation leaves the host selection alone',async()=>{
 const f=fixture(),t=f.track;
 t.fire('pointerdown',8);t.fire('pointermove',308);f.advance(20);
 assert.deepEqual(f.commits,[]);
 t.fire('pointerup',308);t.fire('lostpointercapture',308);
 await Promise.resolve();assert.deepEqual(f.commits,[3]);
 t.fire('pointerdown',308);t.fire('pointermove',8);f.advance(20);t.fire('pointercancel',8);
 assert.deepEqual(f.commits,[3]);
 assert.equal(t.getAttribute('aria-valuenow'),'3');
 f.stop();
});

test('repeated clicks update the owning session without activating a dismissing radio',async()=>{
 const f=fixture();
 for(const x of [108,308,208,208]){
   f.track.fire('pointerdown',x);f.track.fire('pointerup',x);await Promise.resolve();
 }
 assert.deepEqual(f.commits,[1,3,2]);assert.deepEqual(f.nativeClicks,[]);
 assert.equal(f.track.getAttribute('aria-valuenow'),'2');f.stop();
});
test('failed effort selection reverts the preview without a second submission',async()=>{
 const f=fixture('failure');
 f.track.fire('pointerdown',308);f.track.fire('pointerup',308);await Promise.resolve();
 assert.equal(f.track.getAttribute('aria-valuenow'),'0');
 assert.deepEqual(f.nativeClicks,[]);f.stop();
});
test('legacy picker defers the dismissing native action until confirmation',()=>{
 const f=fixture('legacy');
 for(const x of [108,208]){f.track.fire('pointerdown',x);f.track.fire('pointerup',x)}
 assert.deepEqual(f.nativeClicks,[]);
 f.track.listeners.get('keydown')({key:'Enter',preventDefault(){},stopPropagation(){}});
 assert.deepEqual(f.nativeClicks,[2]);f.stop();
});
