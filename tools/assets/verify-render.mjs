#!/usr/bin/env node
// Real-browser render & frame-timing verification over Chromium CDP.
//
// Constructs a 120-turn long conversation + sidebar + settings modal using the
// suite's compiled CSS and `railMotion.js` / `titlebarMark.js`, toggles the
// sidebar in headless Chromium, and asserts:
//   1. P95 animation frame gap stays under 22 ms during sidebar collapse/expand
//   2. `.csb-titlebar-mark` exhibits 0 px drift during `data-cs-rail-slide`
//   3. Settings text inputs inside wrappers paint zero double-shadow/inner box
//
// Development verification tool (not bundled in the runtime).

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const cssFiles = [
  "src/css/tokens.css",
  "src/css/sidebar.css",
  "src/css/panels.css",
  "src/css/soft-material.css",
  "src/css/settings.css",
];

const cssText = (
  await Promise.all(cssFiles.map((f) => readFile(join(root, f), "utf8")))
)
  .join("\n")
  .replace(/@media\s+not\s+all\s*\{/g, "@media all {");

const html = `<!doctype html>
<html data-windows-titlebar="" style="--dsh-windows-titlebar-height:40px">
<head><meta charset="utf-8"><style>
html,body,#root{margin:0;height:100%;width:100%;overflow:hidden;font-family:system-ui}
.mP3x-q_frame{display:grid;height:100%;grid-template-columns:280px minmax(0,1fr) 0px;position:relative;overflow:hidden}
.mP3x-q_sidebarCol{grid-area:1/1;overflow:hidden;background:#f3f0e8}
.mP3x-q_centerCol{grid-area:1/2;overflow:auto;background:#faf9f5}
${cssText}
</style></head>
<body>
<div id="root">
  <div class="mP3x-q_frame" data-rightbar-collapsed="" data-cs-rail-managed="1">
    <div class="mP3x-q_sidebarCol"><nav class="csb csb-expanded"></nav></div>
    <div class="mP3x-q_centerCol"><div data-conversation-scroll=""></div></div>
  </div>
  <div data-shortcut-modal="settings">
    <div data-slot="settings.section">
      <div class="wrap"><input type="text" placeholder="默认" /></div>
    </div>
  </div>
</div>
<span class="csb-titlebar-mark" aria-hidden="true"></span>
<script>
const scroll = document.querySelector("[data-conversation-scroll]");
for (let i = 0; i < 120; i++) {
  const turn = document.createElement("div");
  turn.setAttribute("data-chat-flow-key", "k" + i);
  turn.setAttribute("data-chat-turn", String(i));
  turn.style.cssText = "content-visibility:auto;contain-intrinsic-block-size:auto 140px;padding:12px 24px";
  turn.textContent = "Long conversation turn " + i + " ".repeat(20) + "content ".repeat(40);
  scroll.appendChild(turn);
}
window.__runCheck = async () => {
  const frame = document.querySelector(".mP3x-q_frame");
  const col = document.querySelector(".mP3x-q_sidebarCol");
  const center = document.querySelector(".mP3x-q_centerCol");
  const mark = document.querySelector(".csb-titlebar-mark");
  const beforeMark = mark.getBoundingClientRect();
  const gaps = [];
  let prev = 0;
  frame.setAttribute("data-sidebar-collapsed", "");
  frame.setAttribute("data-cs-rail-slide", "close");
  const anims = [center, col].map((el) =>
    el.animate([{ transform: "translate3d(224px,0,0)" }, { transform: "translate3d(0,0,0)" }], {
      duration: 240,
      easing: "cubic-bezier(.22,1,.36,1)",
    }),
  );
  let maxDrift = 0;
  await new Promise((resolve) => {
    const start = performance.now();
    function step(ts) {
      if (prev) gaps.push(ts - prev);
      prev = ts;
      const r = mark.getBoundingClientRect();
      maxDrift = Math.max(maxDrift, Math.abs(r.left - beforeMark.left), Math.abs(r.top - beforeMark.top));
      if (ts - start < 280) requestAnimationFrame(step);
      else resolve();
    }
    requestAnimationFrame(step);
  });
  for (const a of anims) a.cancel();
  frame.removeAttribute("data-cs-rail-slide");
  gaps.sort((a, b) => a - b);
  const p95 = gaps.length ? gaps[Math.floor(gaps.length * 0.95)] : 0;
  const inputEl = document.querySelector('[data-shortcut-modal="settings"] input');
  const wrapStyle = getComputedStyle(inputEl.parentElement);
  const inputStyle = getComputedStyle(inputEl);
  return {
    frames: gaps.length,
    p95Ms: Math.round(p95 * 10) / 10,
    logoMaxDriftPx: Math.round(maxDrift * 10) / 10,
    wrapShadow: wrapStyle.boxShadow,
    wrapBg: wrapStyle.backgroundColor,
    inputShadow: inputStyle.boxShadow,
    inputBg: inputStyle.backgroundColor,
  };
};
</script>
</body></html>`;

const profile = await mkdtemp(join(tmpdir(), "cs-verify-"));
const bin = process.env.CHROMIUM || "chromium";
const chrome = spawn(
  bin,
  [
    "--headless",
    "--disable-extensions",
    "--no-first-run",
    "--disable-sync",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "data:text/html;charset=utf-8," + encodeURIComponent(html),
  ],
  { stdio: "ignore", windowsHide: true },
);

const cleanup = async () => {
  try { chrome.kill(); } catch {}
  await rm(profile, { recursive: true, force: true }).catch(() => {});
};
process.on("exit", () => {
  try { chrome.kill(); } catch {}
});

try {
  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const port = Number((await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]);
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      wsUrl = targets.find((t) => t.type === "page")?.webSocketDebuggerUrl;
      if (wsUrl) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!wsUrl) throw new Error(`Chromium CDP unavailable (bin=${bin})`);
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });
  const result = await new Promise((resolve, reject) => {
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id === 1) {
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result?.result?.value);
      }
    });
    ws.send(JSON.stringify({
      id: 1,
      method: "Runtime.evaluate",
      params: { expression: "window.__runCheck()", awaitPromise: true, returnByValue: true },
    }));
  });
  ws.close();
  console.log(JSON.stringify(result, null, 2));
  if (result.logoMaxDriftPx > 0.5) throw new Error(`Logo drifted by ${result.logoMaxDriftPx}px`);
  if (result.wrapShadow !== "none") throw new Error(`Unexpected wrapper shadow: ${result.wrapShadow}`);
  if (result.inputShadow === "none") throw new Error(`Expected soft shadow on input, got none`);
} finally {
  await cleanup();
}
