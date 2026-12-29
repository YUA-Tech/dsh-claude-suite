// Run the actual DSH web app with a temporary profile and a loopback SSE model.
// DSH itself is a test input, never a production dependency of the plugin.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { resolve, join, dirname } from "node:path";
import { once } from "node:events";
import { chromium } from "playwright-core";
const [bin, path = "."] = process.argv.slice(2);
if (!bin)
  throw Error("Pass the path to @deepseek-ai/dsh/lib/bin.js and optionally a built plugin directory");
const cli = resolve(bin),
  suite = resolve(path);
const manifest = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
const version = manifest(suite).version;
const host = manifest(dirname(dirname(cli))).version;
const baseline = version === "1.0.6";
const temp = mkdtempSync(join(tmpdir(), "suite-web-"));
const home = join(temp, "home"),
  profile = join(temp, "dsh", "profiles", "web");
const env = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  TMPDIR: temp,
  HOME: home,
  USERPROFILE: home,
  DSH_HOME: join(temp, "dsh"),
  SUITE_LOCAL_TEST: "local-fixture",
  DO_NOT_TRACK: "1",
  NO_PROXY: "localhost,127.0.0.1",
};
const stress = process.env.DSH_WEB_STRESS === "1";
const supplement = stress ? " 长段落包含 **加粗文本** 与 `inline`，用于检验持续更新。".repeat(8) : "";
const parts = [
  "测试开始。\n\n",
  ...Array.from(
    { length: 84 },
    (_, i) => "第" + i + "行文本，👩🏽‍💻 渲染中。" + supplement + (i % 4 === 3 ? "\n\n" : ""),
  ),
  "\n\n~~~js\n",
  ...Array.from({ length: 60 }, (_, i) => "const n" + i + " = " + i + ";\n"),
  "~~~\n\n",
  ...Array(36).fill("结尾。"),
  "STREAM-END-OK",
];
let calls = 0,
  aborted = false;
const model = createServer((req, res) => {
  req.resume();
  if (req.url !== "/v1/chat/completions") {
    res.writeHead(404);
    res.end();
    return;
  }
  calls++;
  const number = calls;
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  let index = 0;
  function send(delta, finish_reason = null) {
    res.write(
      "data: " +
        JSON.stringify({
          id: "echo",
          object: "chat.completion.chunk",
          created: Math.floor(Date.now() / 1000),
          model: "echo",
          choices: [{ index: 0, delta, finish_reason }],
        }) +
        "\n\n",
    );
  }
  send({ role: "assistant" });
  const timer = setInterval(() => {
    // The interrupt case stays open until DSH cancels, even when CPU
    // throttling delays Playwright input. Never race a normal model finish.
    if (number === 2 && index === 10) {
      clearInterval(timer);
      return;
    }
    if (index < parts.length) return send({ content: parts[index++] });
    clearInterval(timer);
    send({}, "stop");
    res.end("data: [DONE]\n\n");
  }, 23);
  res.on("close", () => {
    clearInterval(timer);
    if (number === 2 && index < parts.length) aborted = true;
  });
});
let app, browser;
const launch = (args) =>
  spawn(process.execPath, [cli, "web", ...args], { cwd: home, env, stdio: ["ignore", "pipe", "pipe"] });
try {
  mkdirSync(join(home, "worktree"), { recursive: true });
  const setup = launch(["--help"]);
  setup.stdout.resume();
  setup.stderr.resume();
  assert.equal((await once(setup, "exit"))[0], 0);
  model.listen(0, "127.0.0.1");
  await once(model, "listening");
  mkdirSync(join(profile, "node_modules"), { recursive: true });
  symlinkSync(suite, join(profile, "node_modules", "dsh-claude-suite"), "junction");
  writeFileSync(
    join(profile, "cordis.patch.yml"),
    `- id: llm-pi-ai
  config:
    providers:
      suite-local:
        displayName: Suite Local
        apiKeyEnv: SUITE_LOCAL_TEST
        api: openai-completions
        baseURL: http://127.0.0.1:${model.address().port}/v1
        models:
          - id: echo
            name: Suite Test
            contextWindow: 262144
            maxTokens: 8192
- id: agent-default-model
  config:
    provider: suite-local
    model: echo
- id: session-title-llm
  disabled: true
`,
  );
  app = launch([
    "--patch",
    join(suite, "cordis.patch.yml"),
    "--no-open",
    "--host",
    "127.0.0.1",
    "--port",
    "0",
  ]);
  const url = await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(Error("DSH boot timeout")), 30000);
    app.once("exit", () => {
      clearTimeout(timer);
      fail(Error("DSH terminated"));
    });
    let log = "";
    const read = (chunk) => {
      log = (log + chunk).slice(-4096);
      const match = log.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+(?=\s)/);
      if (match) {
        clearTimeout(timer);
        ok(match[0]);
        log = "";
      }
    };
    app.stdout.on("data", read);
    app.stderr.on("data", read);
  });
  browser = await chromium.launch(
    process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chrome" },
  );
  const page = await browser.newPage({ viewport: { width: 1460, height: 900 }, locale: "en-US" });
  const errors = [],
    failed = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (res) => {
    if (res.status() >= 400) failed.push([res.status(), new URL(res.url()).pathname]);
  });
  await page.route("**/*", (route) => {
    const target = new URL(route.request().url());
    return target.hostname === "127.0.0.1" || !/^https?:$/.test(target.protocol)
      ? route.continue()
      : route.abort();
  });
  await page.goto(url).catch(() => {
    throw Error("Could not open the isolated DSH profile");
  });
  page.setDefaultTimeout(15000);
  const button = (name) => page.getByRole("button", { name, exact: true }).first();
  await page.locator("nav.csb").first().waitFor();
  await button("Continue")
    .click({ timeout: 3500 })
    .catch(() => {});
  const input = page.locator('[data-composer-input][contenteditable="true"]').first();
  await page.waitForTimeout(500);
  // Slow cold starts can mount the editor after the workspace control.
  if (!await input.waitFor({timeout:1500}).then(()=>true,()=>false)) {
    await page.getByText("Choose workspace", { exact: true }).first().click();
    await button("worktree").dblclick();
    if (await button("Open").isVisible()) await button("Open").click();
  }
  await input.waitFor();
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button")].some((btn) =>
      [btn.title, btn.ariaLabel, btn.innerText].includes("Suite Test"),
    ),
  );
  const cascade = await page.evaluate(async () => {
    const after = () =>
      document.head.querySelectorAll('[data-cs-theme] ~ style[data-plugin^="@deepseek-ai/dsh-"]').length;
    const initial = after();
    const style = document.createElement("style");
    style.dataset.plugin = "@deepseek-ai/dsh-client-ui-chat";
    style.dataset.path = "test-late.css";
    style.textContent = ":root{--claude-stream-settle-ms:9999ms}";
    document.head.append(style);
    await new Promise(requestAnimationFrame);
    const computed = getComputedStyle(document.documentElement)
      .getPropertyValue("--claude-stream-settle-ms")
      .trim();
    const late = after();
    style.remove();
    return { initial, late, computed };
  });
  if (!baseline) {
    assert.equal(cascade.initial, 0);
    assert.equal(cascade.late, 0);
    assert.ok(cascade.computed && cascade.computed !== "9999ms");
  }
  const cdp = await page.context().newCDPSession(page);
  const rate = stress ? Number(process.env.DSH_WEB_RATE || 3) : 1;
  if (rate !== 1) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  }
  await cdp.send("Performance.enable");
  const snapshot = async () =>
    Object.fromEntries(
      (await cdp.send("Performance.getMetrics")).metrics.map(({ name, value }) => [name, value]),
    );
  const activity = await page.evaluate(async () => {
    const snapshot = () => window.__CLAUDE_SUITE_ENGINE__.snapshot();
    const before = snapshot();
    const sleep = ms => new Promise(r=>setTimeout(r,ms));
    dispatchEvent(new Event("blur"));
    await sleep(250);
    const first = snapshot();
    await sleep(1400);
    const second = snapshot();
    const decorations = document.getAnimations().filter(a =>
      /^(cs-|csb-|claude-|csu-)/.test(a.animationName) && a.playState === "running" &&
      a.effect?.getTiming().iterations === Infinity).length;
    dispatchEvent(new Event("focus"));
    await sleep(350);
    const resumed = snapshot();
    return {before:before.desktop,blur:first.desktop,delta:second.frames-first.frames,decorations,focus:resumed.desktop};
  });
  if (activity.before) {
    assert.equal(activity.blur.paused,true);
    assert.equal(activity.blur.armed+activity.delta+activity.decorations,0);
    assert.equal(activity.focus.paused,false);
  }
  const initial = await snapshot();
  await input.click();
  await page.keyboard.insertText("Test local streaming in DSH");
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () =>
      document.querySelector("[data-streaming]") &&
      window.__CLAUDE_SUITE_ENGINE__.snapshot().stream.streaming,
  );
  const monitor = page.evaluate(async () => {
    const scroll = document.querySelector("[data-conversation-session] [data-conversation-scroll]");
    const metrics = { maxLive: 0, inStream: false, highlights: 0 };
    // Native wheel input lands in the compositor before ResizeObserver.
    // Writing scrollTop during RAF would race the host's pending layout.
    let previous = scroll.scrollTop,
      armed = false;
    const wheel = () => {
      armed = true;
      metrics.wheel = previous;
      sample();
    };
    const sample = () => {
      const top = scroll.scrollTop;
      if (armed && top + 30 < previous && !metrics.reader) {
        metrics.reader = { top, at: performance.now() };
      }
      if (armed || top > previous) previous = top;
    };
    scroll.addEventListener("wheel", wheel, { capture: true, passive: true });
    scroll.addEventListener("scroll", sample, { passive: true });
    let longTasks = 0, maxFrameLayoutMs = 0, lazyFontLayoutMs = 0;
    // Attribute synchronous style/layout time without persisting profile URLs.
    const longFrame = new PerformanceObserver(entries=>{
      for (const task of entries.getEntries()) for (const script of task.scripts || []) {
        const ms=script.forcedStyleAndLayoutDuration || 0;
        maxFrameLayoutMs=Math.max(maxFrameLayoutMs,ms);
        if (/client-lazy[.]/.test(script.sourceURL) && /loadingdone/.test(script.invoker))
          lazyFontLayoutMs+=ms;
      }
    });
    if (PerformanceObserver.supportedEntryTypes.includes("long-animation-frame"))
      longFrame.observe({type:"long-animation-frame"});
    const observer = new PerformanceObserver(entries=>longTasks+=entries.getEntries().length);
    observer.observe({type:"longtask"});
    const time = performance.now();
    let last = time;
    const gaps = [];
    while (performance.now() - time < 12000) {
      await new Promise(requestAnimationFrame);
      const timestamp = performance.now();
      gaps.push(timestamp - last);
      last = timestamp;
      const snap = window.__CLAUDE_SUITE_ENGINE__.snapshot();
      metrics.maxLive = Math.max(metrics.maxLive, snap.streamPacing?.live || 0);
      metrics.highlights = Math.max(metrics.highlights, snap.streamFade?.items || 0);
      metrics.inStream ||= snap.stream.activeChase;
      if (
        !snap.stream.streaming &&
        document.body.textContent.includes("STREAM-END-OK") &&
        (metrics.reader?.after !== undefined || performance.now() - time > 7500)
      )
        break;
      if (
        metrics.reader &&
        metrics.reader.after === undefined &&
        performance.now() - metrics.reader.at > 380
      ) {
        metrics.reader.after = scroll.scrollTop;
        delete metrics.reader.at;
      }
    }
    scroll.removeEventListener("wheel", wheel, true);
    scroll.removeEventListener("scroll", sample);
    longTasks+=observer.takeRecords().length;
    observer.disconnect();
    longFrame.disconnect();
    gaps.sort((a, b) => a - b);
    return {
      ...metrics,
      longTasks, maxFrameLayoutMs, lazyFontLayoutMs,
      fps: +(1000*gaps.length/(last-time)).toFixed(2),
      frames: gaps.length,
      over50: gaps.filter((ms) => ms > 50).length,
      p95Ms: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1),
    };
  });
  const scrollSelector = "[data-conversation-session] [data-conversation-scroll]";
  const area = await page.locator(scrollSelector).first().boundingBox();
  await page.mouse.move(area.x + area.width * 0.52, area.y + Math.min(150, area.height * 0.33));
  await page.waitForFunction((selector) => {
    const scroller = document.querySelector(selector);
    return scroller && scroller.scrollTop > 500;
  }, scrollSelector);
  await page.mouse.wheel(0, -420);
  await input.click();
  await page.keyboard.insertText("输入测试 👨‍💻");
  await page.waitForFunction(() =>
    document.querySelector("[data-composer-input]")?.textContent.includes("输入测试"),
  );
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  const reading = await monitor;
  await page.waitForTimeout(800);
  const final = await snapshot();
  const perf = {};
  for (const key of [
    "LayoutCount",
    "RecalcStyleCount",
    "LayoutDuration",
    "RecalcStyleDuration",
    "ScriptDuration",
    "TaskDuration",
    "Timestamp",
  ])
    perf[key] = +(final[key] - initial[key]).toFixed(5);
  const capture = await page.evaluate(() => {
    const snap = window.__CLAUDE_SUITE_ENGINE__.snapshot();
    const text = [...document.querySelectorAll('[data-chat-group-part="response"]')]
      .map((row) => row.textContent)
      .join("");
    return {
      text,
      version: snap.version,
      stream: snap.stream,
      pace: snap.streamPacing,
      bridge: snap.fadeBridge,
      theme: snap.themeOrder,
      fadeItems: snap.streamFade?.items,
      guard: snap.guard,
      taskErrors: snap.taskErrors,
      domErrors: snap.domErrors,
    };
  });
  const { text, ...result } = capture;
  const rows = [...text.matchAll(/第(\d+)行文本，👩🏽‍💻 渲染中。/gu)].map((m) => Number(m[1]));
  console.log(
    JSON.stringify(
      {
        host,
        version,
        chromium: browser.version(),
        stress, rate,
        units: parts.join("").length,
        calls,
        packets: parts.length,
        rows: rows.length,
        cascade,
        activity,
        reading,
        perf,
        failed,
        errors,
        ...result,
      },
      null,
      2,
    ),
  );
  assert.equal(capture.version, version);
  assert.deepEqual(
    rows,
    Array.from({ length: 84 }, (_, index) => index),
  );
  for (let index = 0; index < 60; index++)
    assert.ok(text.includes("const n" + index + " = " + index + ";"));
  assert.ok(text.includes("结尾。".repeat(36) + "STREAM-END-OK"));
  assert.equal(calls, 1);
  assert.deepEqual(errors, []);
  assert.deepEqual(result.guard, {});
  assert.equal(result.taskErrors + result.domErrors, 0);
  assert.equal(result.stream.streaming, false);
  if (!baseline) {
    assert.deepEqual(failed, []);
    assert.equal(await page.locator("[data-cs-prose]").count(), 0);
    assert.equal(result.pace.bound, true);
    assert.equal(result.pace.live + result.pace.errors + result.bridge.observers + result.fadeItems, 0);
    assert.ok(reading.maxLive && reading.highlights && result.bridge.commitBatches);
    assert.ok(result.stream.chatBinding.nodeEvents && result.stream.chatBinding.runChanges);
    assert.equal(result.stream.chatBinding.watchedNodes, 0);
    assert.ok(result.stream.nativeViewportReads > 0 && !reading.inStream);
    assert.equal(result.stream.followCompleted, 0);
    assert.ok(reading.reader && Math.abs(reading.reader.top - reading.reader.after) < 5);
    await input.click();
    await page.keyboard.insertText("Interrupt this second turn");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__CLAUDE_SUITE_ENGINE__.snapshot().streamPacing.live > 0);
    await page.waitForTimeout(360);
    const stopping = performance.now();
    await button("Stop generating").click();
    await page.waitForFunction(() => {
      const snap = window.__CLAUDE_SUITE_ENGINE__.snapshot();
      return (
        !snap.stream.streaming &&
        !snap.streamPacing.live &&
        !snap.fadeBridge.observers &&
        !snap.stream.chatBinding.watchedNodes &&
        !snap.streamFade.items
      );
    });
    const stopMs = Math.round(performance.now() - stopping);
    await page.waitForTimeout(350);
    assert.equal(calls, 2);
    assert.equal(aborted, true);
    assert.equal(await page.locator("[data-cs-prose]").count(), 0);
    const interrupted = await page.evaluate(() => {
      const snap = window.__CLAUDE_SUITE_ENGINE__.snapshot();
      return {
        valid: document.body.textContent.split("STREAM-END-OK").length === 2,
        errors: snap.taskErrors + snap.domErrors + snap.streamPacing.errors,
        observers: snap.fadeBridge.observers,
        watchedNodes: snap.stream.chatBinding.watchedNodes,
        live: snap.streamPacing.live,
      };
    });
    const before = await page
      .locator("[data-conversation-session]")
      .first()
      .getAttribute("data-conversation-session");
    await button("New session").click();
    await page.waitForFunction((previous) => {
      const session = document
        .querySelector("[data-conversation-session]")
        ?.getAttribute("data-conversation-session");
      const snap = window.__CLAUDE_SUITE_ENGINE__.snapshot();
      return (
        session !== previous &&
        !document.body.textContent.includes("STREAM-END-OK") &&
        !snap.stream.chatBinding.watchedNodes &&
        !snap.streamPacing.live &&
        !snap.fadeBridge.observers
      );
    }, before);
    console.log(JSON.stringify({ interrupted, aborted, stopMs, switched: true }));
    assert.deepEqual(interrupted, { valid: true, errors: 0, observers: 0, watchedNodes: 0, live: 0 });
    assert.deepEqual(errors, []);
    assert.deepEqual(failed, []);
  }
} finally {
  await browser?.close();
  if (app && app.exitCode === null) {
    const stopped = once(app, "exit");
    app.kill();
    await stopped;
  }
  model.closeAllConnections();
  model.close();
  rmSync(temp, { recursive: true, force: true });
}
