import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync,readFileSync} from "node:fs";
import postcss from "postcss";

test("decorative loops bound the fastest keyframe segment and transitions avoid layout",()=>{
  const rules=new Map(), loops=[];
  for(const file of readdirSync("src/css").filter(name=>name.endsWith(".css"))){
    const sheet=postcss.parse(readFileSync("src/css/"+file,"utf8"));
    sheet.walkAtRules("keyframes",rule=>rules.set(rule.params,rule));
    sheet.walkDecls(decl=>{
      if (decl.prop==="animation" && /\binfinite\b/.test(decl.value)) loops.push(decl.value);
      if (/^transition(-property)?$/.test(decl.prop))
        assert.doesNotMatch(decl.value,/(?:^|,\s*)(?:all|(?:max-|min-)?(?:width|height)|(?:grid-template-)?(?:rows|columns)|top|left|right|bottom|padding|margin|background|box-shadow|filter|backdrop-filter)\b/,file+" "+decl);
    });
  }
  assert.ok(loops.length>0);
  for (const value of loops) {
    const match=/^(\S+)\s+([.\d]+)(ms|s)\s+steps\((\d+)/.exec(value);
    assert.ok(match,value);
    const [,name,number,unit,steps]=match;
    const duration=Number(number)*(unit==="ms"?.001:1);
    const offsets=new Set([0,100]);
    rules.get(name).walkRules(rule=>{
      for (const key of rule.selectors) offsets.add(key==="from"?0:key==="to"?100:parseFloat(key));
      rule.walkDecls(d=>assert.match(d.prop,/^(?:opacity|transform|scale|translate|rotate)$/));
    });
    const sorted=[...offsets].sort((a,b)=>a-b);
    for(let i=1;i<sorted.length;i++)
      assert.ok(100*Number(steps)/(duration*(sorted[i]-sorted[i-1]))<=15.001,name);
  }
});
