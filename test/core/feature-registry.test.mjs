import test from "node:test";
import assert from "node:assert/strict";
import {createFeatureRegistry} from "../../src/app/featureRegistry.js";

function fixture() {
  const events=[], loads=[], controls={};
  const contracts={
    declare(){},off(){events.push("off")},unavailable(){events.push("failed")},
    require(name,{onMissing}){controls.missing=onMissing;return ()=>events.push("detach")},
  };
  const registry=createFeatureRegistry({
    env:{document:{
      head:{querySelector:()=>null,insertBefore:()=>events.push("css")},
      createElement:()=>({setAttribute(){},remove:()=>events.push("remove")}),
    }},
    host:{effect(fn){controls.stop=fn()}},
    toggles:{is:()=>true,watch(key,apply){controls.toggle=apply}},
    lazy:{afterPaint:()=>new Promise(resolve=>loads.push(resolve))},
    contracts,cse:{resources:{transaction:fn=>fn(),scope:()=>({own(fn){this.dispose=fn}})}},
  });
  const install=()=>{events.push("start");return ()=>events.push("release")};
  return {events,loads,controls,contracts,registry,install};
}
test("an old deferred load cannot insert CSS or install after reactivation",async()=>{
  const {registry,controls,events,loads,install}=fixture();
  registry.registerLazyFeature("a",install,{releaseOnMissing:true},"key");
  controls.toggle(false);
  controls.toggle(true);
  for (const resolve of loads.reverse()) resolve({styles:{key:"a{}"}});
  await Promise.resolve();
  controls.missing();
  controls.missing();
  controls.stop();
  controls.stop();
  assert.deepEqual(events,["off","css","start","release","remove","detach"]);
});
test("contract registration failure rolls back an installed feature",()=>{
  const {registry,contracts,install,events,controls}=fixture();
  contracts.require=()=>{throw Error("contract")};
  registry.registerFeature("a",install,{});
  controls.stop();
  assert.deepEqual(events,["start","release","failed"]);
});
test("synchronous disable inside install releases the late disposer",()=>{
  const {registry,controls,events,install}=fixture();
  let first=true;
  registry.registerFeature("a",()=>{
    if(first) first=false;
    else controls.toggle(false);
    return install();
  },null,"a");
  controls.toggle(true);
  controls.stop();
  assert.deepEqual(events,["start","release","off","start","release"]);
});
