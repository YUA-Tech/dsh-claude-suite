// node tools/bench/bench-cse.mjs /path/to/previous/src
// Synthetic dispatch only. No DOM, paint or GPU time is inferred.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
async function setup(root) {
  const load = async name => (await import(pathToFileURL(resolve(root,'engine',name+'.js')))).default;
  const common = (await load('common'))();
  const motion = (await load('motion'))({blocked:()=>false,suppressed:()=>false},common,(await load('pose'))(common),
    (await load('compositor'))(),(await load('layers'))());
  const api = (await load('cse'))((await load('geometry'))(),(await load('guard'))(),motion,
    (await load('resources'))(),(await load('style'))());
  let frame, stamp=0;
  const c = api.createCse({performance,console,document:{visibilityState:'visible'},
    requestAnimationFrame(fn){frame=fn;return 1}, cancelAnimationFrame(){frame=null}});
  c.start({},'quality');
  const noop=()=>{}, identity=x=>x;
  return (n,width)=>{
    const start=performance.now();
    for(let i=0;i<n;i++){
      if(!width)c.schedule(noop);
      for(let j=0;j<width;j++){
        c.schedule(noop,'read');
        c.schedulePipeline(identity,identity,noop);
        c.schedule(noop);
      }
      frame(stamp+=16.67);
    }
    const elapsed=performance.now()-start;
    assert.equal(c.snapshot().pendingTasks,0);
    assert.equal(c.snapshot().taskErrors,0);
    return elapsed;
  };
}
assert(process.argv[2],'pass baseline src directory');
const run=[await setup(process.argv[2]),await setup('src')];
for(const [n,width] of [[50000,0],[12000,4],[1200,64]]){
  const samples=[[],[]];
  for(let round=0;round<15;round++)for(const i of [round%2,1-round%2]){
    const ms=run[i](n,width);
    if(round>=4)samples[i].push(ms);
  }
  const [before,after]=samples.map(a=>a.sort((x,y)=>x-y)[5]);
  console.log({n,width,before,after,reduction:100*(1-after/before)});
}
