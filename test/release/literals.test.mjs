import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {poolLiterals} from "../../tools/build/literals.mjs";
import {gzipSync} from "node:zlib";

test("sharing leaves keys, lexical bindings, case and return tokens intact",()=>{
  const words=Array.from({length:24},(_,i)=>JSON.stringify("data-claude-panel-selector-"+i));
  const list=Array.from({length:1500},(_,i)=>words[(i*i+Math.floor(i/31))%words.length]).join(",");
  const source='(()=>{const aa=3,arr=['+list+'];const obj={'+words[0]+':aa};function read(x){switch(x){case'+words[0]+':return'+words[1]+';default:return x}}return JSON.stringify([obj,arr.map(read)])})();';
  const packed=poolLiterals(source);
  assert.ok(packed.length<source.length);
  assert.ok(gzipSync(packed,{level:9}).length<gzipSync(source,{level:9}).length);
  assert.equal(vm.runInNewContext(packed),vm.runInNewContext(source));
  assert.equal(poolLiterals('(()=>{"use strict";return 1})();'),'(()=>{"use strict";return 1})();');
});
