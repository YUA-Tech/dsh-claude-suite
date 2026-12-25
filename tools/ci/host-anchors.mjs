// Usage: node tools/ci/host-anchors.mjs <extracted npm package root>
import {readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";
import {hostAnchors} from "../../src/engine/hostAnchors.js";
const versions = JSON.parse(readFileSync("package.json")).engines.dsh.split(" || ");
const packages = ["client-ui-chat", "client-ui-layout", "client-ui-conversation", "client-ui-primitives", "client-ui-context-menu"] ;
if (process.argv[2] === "--packages") {
  for (const version of versions) for (const name of packages) console.log(version, name);
  process.exit(0);
}
if (!process.argv[2]) throw Error("Expected an extracted package root");
const sources = versions.map(version => packages.map(name => {
  const dir = join(process.argv[2], version, name, "package");
  const pkg = JSON.parse(readFileSync(join(dir,"package.json")));
  if (pkg.version !== version || pkg.name !== "@deepseek-ai/dsh-" + name) throw Error(dir);
  const src = join(dir,"src");
  return readdirSync(src,{recursive:true}).filter(file => /\.(tsx?|css)$/.test(file))
    .map(file => readFileSync(join(src,file),"utf8")).join("\n");
}));
const rows = [];
rows.push("| 标记 | "+versions.join(" | ")+" |");
rows.push("|---|"+"---|".repeat(versions.length));
for (const [, , selectors] of hostAnchors) for (const selector of selectors) {
  const token = selector.includes("assistant-step")
    ? "assistant-step"
    : selector.match(/data-[\w-]+|--dsh-model-anchor|composerHero|sidebarCol|titleGroup|headerUtilities/)[0];
  const pattern = new RegExp("(?<![\\w-])"+token+"(?![\\w-])");
  const cells = sources.map(group => group.map((text,i) => pattern.test(text) ? ["C","L","V","P","M"][i] : "").join("") || "–");
  rows.push("| `"+token+"` | "+cells.join(" | ")+" |");
}

const table = rows.join("\n");
console.log(table);
if (process.argv.includes("--check")) {
  const doc = readFileSync("docs/RUNTIME.md", "utf8").replaceAll("\r\n", "\n");
  const recorded = doc.match(/^\| 标记 [^\n]*(?:\n\|[^\n]*)*/m)?.[0];
  if (recorded !== table) throw Error("Host anchor matrix changed. Review the output and update docs/RUNTIME.md.");
}
