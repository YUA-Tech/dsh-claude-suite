import {Context} from "@deepseek-ai/cordis";
import {apply} from "@deepseek-ai/dsh-session-persistence-jsonl";
import {SESSION_FORMAT_VERSION as version} from "@deepseek-ai/dsh-session";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

const expected = process.argv[3];
if (expected) {
  const manifest = new URL("./node_modules/@deepseek-ai/dsh-session-persistence-jsonl/package.json",import.meta.url);
  const actual = JSON.parse(fs.readFileSync(manifest,"utf8")).version;
  assert.equal(actual, expected);
  const pkg = JSON.parse(fs.readFileSync(path.resolve(process.argv[2],"package.json"),"utf8"));
  assert.ok(pkg.engines.dsh.split(" || ").includes(actual));
}
const {installSessionDelete}=await import(pathToFileURL(path.resolve(process.argv[2],"lib/server/session-delete.js")));
for (const compression of ["zstd","none"]) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"suite-ci-"));
  const id="test-中文", ctx=new Context();
  try {
    await apply(ctx,{root,compression});
    const p=ctx.sessionPersistence;
    const h=await p.create({id,version,isSeeded:false,createdAt:123456,cwd:root});
    await h.flush();
    let handler;
    const agents=new Map(),sessions=new Map();
    installSessionDelete({sessionPersistence:p,connection:{fetch:{register(x){handler=x.fetch}}},
      agents,sessions,waterfall:async()=>[],emit(){},get:key=>key==="sessionController"?{ctx}:undefined,logger:console});
    const capabilities = await handler(new Request("http://localhost/", {method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({operation:"capabilities"})}));
    assert.deepEqual(await capabilities.json(),{permanentDelete:true});
    const call=async()=> (await handler(new Request("http://localhost/",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({sessionId:id})}))).json();
    try {
      assert.equal((await call()).reason,"writer-held");
      assert.ok(await p.stat(id));
    } finally { await h.close(); }
    assert.deepEqual(await call(),{ok:true,alreadyGone:false});
    assert.ok(!(await p.stat(id)));
    assert.deepEqual(await call(),{ok:true,alreadyGone:true});
    assert.ok(!fs.readdirSync(root,{recursive:true}).some(f=>f.includes(".jsonl")));
    // Real Cordis effect handles and JSONL writer, simulated controller ownership.
    const writer=await p.create({id,version,isSeeded:false,createdAt:234567,cwd:root});
    await writer.flush();
    const session={id};
    const rawDispose=ctx.effect(()=>()=>{},'fixture.scope');
    const detach=ctx.effect(function*(){yield rawDispose;yield ()=>{}},'agentLoop.scope('+id+')');
    const agent={id,session,loopCtx:ctx,scope:{rawDispose},phase:{kind:'idle'},status:'running'};
    sessions.set(id,session);
    agents.set(id,agent);
    let closed=0;
    const cleanup=ctx.effect(()=>async()=>{
      await writer.close();
      closed++;
      agents.delete(id);
      sessions.delete(id);
      await detach();
    },'agentLoop.lifecycle('+id+')');
    try {
      assert.equal((await call()).reason,'session-running');
      assert.equal(closed,0);
      agent.status='idle';
      assert.deepEqual(await call(),{ok:true,alreadyGone:false});
      assert.equal(closed,1);
      assert.ok(!(await p.stat(id)));
    } finally { if(!closed) await cleanup(); }
    // A separate, already opened public writer must block permanent removal.
    const created = await p.create({id,version,isSeeded:false,createdAt:345678,cwd:root});
    await created.flush();
    await created.close();
    const held = await p.open(id, "write");
    try {
      assert.equal((await call()).reason, "writer-held");
      assert.ok(await p.stat(id));
    } finally { await held.close(); }
    assert.equal((await call()).ok,true);
    assert.equal(await p.stat(id),undefined);
    console.log(compression,"PASS");
  } finally {
    await ctx.fiber.dispose();
    fs.rmSync(root,{recursive:true,force:true});
  }
}
