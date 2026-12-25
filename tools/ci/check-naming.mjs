// Track short declarations globally and prevent regressions in cleaned files.
// Usage: node tools/ci/check-naming.mjs
// Exit code 1 when the total grows past the ceiling or a clean file regresses.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// `const a = 1`, `let e`, `function f() {}`. Destructuring and rest patterns do
// not match because the next character is `{`, `[` or `.`, not a name.
const DECLARATION = /\b(?:const|let|var|function)\s+([A-Za-z_$])[A-Za-z0-9_$]?\b/g;
const CEILING = 1641;
// Files already written with full names must stay that way.
const CLEAN_FILES = [
  "src/usage/tokenWriter.js",
  "src/sidebar/components/useRailTransition.js",
  "src/sidebar/components/useSelectionSlide.js",
  "src/sidebar/components/useSessionRename.js",
  "src/sidebar/components/useSidebarFocus.js",
  "src/sidebar/components/useSidebarDrag.js",
  "src/sidebar/components/renderNavigation.js",
  "src/sidebar/components/renderBatchBar.js",
  "src/sidebar/components/renderSidebarFooter.js",
  "src/sidebar/components/useSidebarMotionCleanup.js",
  "src/sidebar/components/leadingControls.js",
  "src/app/moduleContracts.js",
];

const counts = [];
for (const entry of readdirSync("src", { recursive: true })) {
  if (!/\.(?:js|mjs)$/.test(entry)) continue;
  const file = join("src", entry).replaceAll("\\", "/");
  const hits = [...readFileSync(file, "utf8").matchAll(DECLARATION)];
  if (hits.length) counts.push({ file, count: hits.length });
}
counts.sort((a, b) => b.count - a.count);
const total = counts.reduce((sum, { count }) => sum + count, 0);
// A renamed file would otherwise drop out of the check without a word.
const missing = CLEAN_FILES.filter((file) => !existsSync(file));
const regressions = CLEAN_FILES.filter(
  (file) => counts.find((row) => row.file === file)?.count > 0,
);

if (process.argv.includes("--list"))
  for (const { file, count } of counts) console.log(String(count).padStart(5), file);
console.log(`short declarations: ${total} / ceiling ${CEILING} across ${counts.length} files`);

if (total > CEILING) {
  console.error(
    `Naming ceiling exceeded by ${total - CEILING}. Use descriptive names for new declarations.`,
  );
  process.exitCode = 1;
}
if (missing.length) {
  console.error("Clean files renamed or removed: " + missing.join(", "));
  process.exitCode = 1;
}
if (regressions.length) {
  console.error("Clean files regressed: " + regressions.join(", "));
  process.exitCode = 1;
}
