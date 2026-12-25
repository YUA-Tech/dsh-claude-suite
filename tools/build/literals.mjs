import {parse} from "acorn";
import {gzipSync} from "node:zlib";

// Share only repeated expression literals in a closed bundle. Keys, directives,
// property names and cross-chunk interfaces stay intact. No runtime decoder.
export function poolLiterals(source,limit=145) {
  if (!source.startsWith("(()=>{")) return source;
  const ast=parse(source,{ecmaVersion:"latest"});
  if (ast.body.length!==1 || ast.body[0].expression?.callee?.body?.body?.[0]?.directive) return source;
  const used=new Set(["do","if","in"]);
  const groups=new Map();
  function visit(node,parent) {
    if (!node?.type) return;
    if (node.type==="Identifier") used.add(node.name);
    const value=node.value;
    if (node.type==="Literal" && typeof value==="string" && parent.key!==node &&
        !parent.directive && value.length>=5 && value.length<500 &&
        !/^(function|object|undefined|string|number|boolean|symbol|bigint)$/.test(value)) {
      const group=groups.get(value) ?? [];
      group.push(node);
      groups.set(value,group);
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) for (const item of child) visit(item,node);
      else if (child?.type) visit(child,node);
    }
  }
  visit(ast);
  const alphabet="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ$_";
  const names=[];
  for (const a of alphabet) for (const b of alphabet+"0123456789")
    if (!used.has(a+b)) names.push(a+b);
  const candidates=[];
  for (const nodes of groups.values()) {
    const gain=(nodes.length-1)*(Buffer.byteLength(nodes[0].raw)-2)-6;
    if (gain>0) candidates.push({nodes,gain});
  }
  candidates.sort((a,b)=>b.gain-a.gain);
  const declarations=[], edits=[];
  for (const {nodes} of candidates.slice(0,Math.min(limit,names.length))) {
    const name=names[declarations.length];
    declarations.push(name+"="+nodes[0].raw);
    for (const {start,end} of nodes) {
      const space=c=>/[\w$]/.test(c) ? " " : "";
      edits.push({start,end,text:space(source[start-1])+name+space(source[end])});
    }
  }
  if (!edits.length) return source;
  const parts=[source.slice(0,6),"const ",declarations.join(","),";"];
  let position=6;
  for (const {start,end,text} of edits.sort((a,b)=>a.start-b.start)) {
    parts.push(source.slice(position,start),text);
    position=end;
  }
  const result=parts.join("")+source.slice(position);
  const gzipBytes=text=>gzipSync(text,{level:9}).length;
  return Buffer.byteLength(result)<Buffer.byteLength(source) && gzipBytes(result)<gzipBytes(source)
    ? result : source;
}
