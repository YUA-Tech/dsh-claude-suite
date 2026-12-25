import {Context} from "@deepseek-ai/cordis";
import {apply} from "@deepseek-ai/dsh-session-persistence-sqlite";
import {SESSION_FORMAT_VERSION as version} from "@deepseek-ai/dsh-session";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

const {installSessionDelete} = await import(pathToFileURL(resolve(process.argv[2],"lib/server/session-delete.js")));
const root = mkdtempSync(join(tmpdir(),"suite-sqlite-"));
const ctx = new Context(), id = "sqlite-check";
try {
  await apply(ctx,{root,compression:"none",recovery:"report",coldAfterDays:0});
  const store = ctx.sessionPersistence;
  const writer = await store.create({id,version,isSeeded:false,createdAt:123456,cwd:root});
  await writer.flush();
  await writer.close();
  const before = await store.stat(id);
  assert.equal(before.header.id,id);
  let handler;
  installSessionDelete({sessionPersistence:store,connection:{fetch:{register(route){handler=route.fetch}}}});
  const call = async payload => (await handler(new Request("http://localhost/",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload),
  }))).json();
  assert.deepEqual(await call({operation:"capabilities"}),{permanentDelete:false});
  assert.equal((await call({sessionId:id})).reason,"unsupported-artifact");
  assert.deepEqual(await store.stat(id),before);
  const reader = await store.open(id,"read");
  await reader.close();
  console.log("SQLite refused deletion, session remains readable PASS");
} finally {
  await ctx.fiber.dispose();
  rmSync(root,{recursive:true,force:true});
}
