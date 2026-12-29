import fs from "node:fs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const source = (p) =>
  fs.readFileSync(p, "utf8").replace("export default function", "function");
// Optional regression ceiling. Unset (the default) keeps this a measurement;
// set it and the same run fails when the history layout slows down. Kept opt-in
// because the numbers depend on the machine running the benchmark.
const maxMs = Number(process.env.HISTORY_MAX_MS || 0);
const setupMaxMs = Number(process.env.HISTORY_SETUP_MAX_MS || 0);
for (const [name, value] of [
  ["HISTORY_MAX_MS", maxMs],
  ["HISTORY_SETUP_MAX_MS", setupMaxMs],
])
  assert.ok(
    Number.isFinite(value) && value >= 0,
    name + " must be a non-negative number of milliseconds",
  );
async function run(browser, file, n) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setContent(
    "<style>#view{height:680px;width:760px;overflow:auto}article{display:flow-root;padding:8px}p{margin:0;line-height:20px}</style><div id=root><div id=view data-conversation-scroll><div data-chat-flow id=flow></div></div></div>",
  );
  await page.addScriptTag({
    content: [file, "src/engine/resources.js", "src/engine/domIndex.js"]
      .map(source)
      .join("\n"),
  });
  const out = await page.evaluate(async ({n,historyMode,groups}) => {
    const {initResources, initHistory, initDomIndex} = globalThis;
    const view = document.querySelector("#view"),
      flow = view.firstChild;
    const turn = (i) =>
      '<article data-chat-turn="' +
      i +
      '" data-chat-flow-key="k' +
      i +
      '" data-chat-flow-kind="user"><p>' +
      ("会话 " + i + " body ").repeat((i % 8) + 1) +
      "</p><p>code &amp; text</p></article>";
    flow.innerHTML = Array.from({ length: n }, (_, i) => turn(i)).join("");
    const rows = Array.from(flow.children),
      next = () => new Promise((r) => requestAnimationFrame(r));
    if (groups) {
      rows[9].insertAdjacentHTML("afterend",
        '<div data-step-process><div data-chat-flow data-step-process-content><div data-chat-flow-key="thought">思考过程</div></div></div>');
    }
    const stats = {};
    let calls = 0,
      elapsed = 0,
      active = false,
      stream,
      fast = false,
      wake;
    const cse = {
      enabled: () => true,
      resources: initResources().createResourceCore(),
      guard: { boundary: () => ({ run: (f) => f() }) },
      countLayout: (k) => (stats[k] = (stats[k] || 0) + 1),
      schedule: (f) =>
        requestAnimationFrame(() => {
          let t = performance.now();
          calls++;
          f();
          elapsed += performance.now() - t;
        }),
      cancel: cancelAnimationFrame.bind(window),
    };
    const measured = () =>
      flow.querySelectorAll("[data-cse-history-measured]").length;
    const opts = { historyLayout: historyMode };
    view.scrollTop = view.scrollHeight;
    const baseHeight = view.scrollHeight;
    const start = performance.now();
    const dispose = initHistory(
      { MUTATION_ATTR: 2, MUTATION_CHILD: 1 },
      {
        nodesMatchSelector: (nodes, sel) =>
          [...nodes].some((e) => e.matches?.(sel) || e.querySelector?.(sel)),
      },
      {
        drainObserverRecords: (o, cb) => {
          const a = o.takeRecords();
          if (a.length) cb(a);
        },
      },
      initDomIndex(),
    ).installHistoryLayout(
      window,
      cse,
      () => () => {},
      () => opts,
      {
        isStreaming: () => active,
        subscribe: (cb) => {
          stream = cb;
          return () => {};
        },
      },
      {
        isScrollingFast: () => fast,
        onScrollIdle: (fn) => {
          wake = fn;
          return () => {};
        },
      },
    );
    for (let i = 0; i < 250 && measured() < n - 2; i++) await next();
    await next();
    await next();
    const setup = Math.round(performance.now() - start),
      count = measured(),
      heightDelta = view.scrollHeight - baseHeight;
    if (count !== n - 2)
      throw Error("count " + count + " " + JSON.stringify(stats));
    const before = stats.layoutMeasured;
    calls = 0;
    elapsed = 0;
    for (let i = 0; i < 12; i++) {
      rows[17].firstChild.firstChild.data = "edited " + i;
      for (let j = 0; j < 3; j++) await next();
    }
    for (let i = 0; i < 100 && measured() < n - 2; i++) await next();
    const edits = {
      calls,
      cpu: +elapsed.toFixed(2),
      measured: stats.layoutMeasured - before,
    };
    const beforeResize = stats.layoutInvalidated || 0;
    for (let i = 0; i < 6; i++) {
      view.style.width = 700 + i * 10 + "px";
      window.dispatchEvent(new Event("resize"));
      await next();
    }
    const cleared = (stats.layoutInvalidated || 0) - beforeResize;
    for (let i = 0; i < 250 && measured() < n - 2; i++) await next();
    active = true;
    stream({ streaming: true });
    rows.at(-1).firstChild.textContent = "streaming";
    await next();
    const streaming = measured();
    active = false;
    stream({ streaming: false });
    for (let i = 0; i < 4; i++) await next();
    view.scrollTop = 0;
    await next();
    await next();
    const top =
      rows[0].getBoundingClientRect().top - view.getBoundingClientRect().top;
    rows[20].firstChild.innerHTML = '<input value="editable">';
    for (let i = 0; i < 5; i++) await next();
    const protectedInput = !rows[20].hasAttribute("data-cse-history-measured");
    fast = true;
    const beforeFling = stats.layoutMeasured;
    for (let i = 0; i < 6; i++) {
      view.scrollTop = view.scrollHeight * (i % 2);
      rows[25].firstChild.textContent = "edit during fling " + i;
      await next();
    }
    const duringFling = stats.layoutMeasured - beforeFling;
    fast = false;
    wake(view);
    for (let i = 0; i < 180 && measured() < n - 3; i++) await next();
    const recovered = rows[25].hasAttribute("data-cse-history-measured");
    flow.insertAdjacentHTML("beforeend", turn(n) + turn(n + 1));
    for (let i = 0; i < 180 && measured() < n - 1; i++) await next();
    const append = measured();
    const latestLive =
      !flow.lastElementChild.hasAttribute("data-cse-history-measured") &&
      !flow.lastElementChild.previousElementSibling.hasAttribute(
        "data-cse-history-measured",
      );
    const keepSelection = window.getSelection();
    keepSelection.selectAllChildren(rows[15].firstChild);
    await next();
    const selected =
      keepSelection.toString().trim() ===
      rows[15].firstChild.textContent.trim();
    keepSelection.removeAllRanges();
    dispose();
    return {
      n,
      setup,
      count,
      heightDelta,
      edits,
      cleared,
      streaming,
      top,
      protectedInput,
      duringFling,
      recovered,
      append,
      latestLive,
      selected,
      left: measured(),
    };
  }, {n,groups: process.env.HISTORY_GROUPS === "1",historyMode: process.env.HISTORY_AUTO === "1" ? "auto" : true});
  await page.close();
  assert.deepEqual(errors, []);
  console.log(file, JSON.stringify(out));
  if (file === "src/features/history.js") {
    assert.equal(out.count, n - 2);
    assert.equal(out.heightDelta, 0);
    assert.equal(out.cleared, 0);
    assert.equal(out.streaming, n - 2);
    assert.equal(out.top, 0);
    assert.equal(out.protectedInput, true);
    assert.equal(out.duringFling, 0);
    assert.equal(out.recovered, true);
    assert.equal(out.append, n - 1);
    assert.equal(out.latestLive, true);
    assert.equal(out.selected, true);
    assert.equal(out.left, 0);
    // Two different budgets, because they measure different things: setup is
    // wall clock on a shared runner and swings with the machine, edit CPU is
    // scheduler work and stays flat.
    if (setupMaxMs > 0)
      assert.ok(
        out.setup <= setupMaxMs,
        `history setup ${out.setup}ms, ceiling ${setupMaxMs}ms`,
      );
    if (maxMs > 0)
      assert.ok(
        out.edits.cpu <= maxMs,
        `history edit cpu ${out.edits.cpu}ms, ceiling ${maxMs}ms`,
      );
  }
  return out;
}

const browser = await chromium.launch(
  process.env.CHROMIUM
    ? { executablePath: process.env.CHROMIUM, headless: true }
    : {
        channel: process.platform === "win32" ? "msedge" : "chrome",
        headless: true,
      },
);
try {
  const runs = Number(process.env.HISTORY_RUNS || 1);
  assert.ok(Number.isInteger(runs) && runs > 0 && runs <= 20);
  for (let i = 0; i < runs; i++) {
    if (process.argv[2]) await run(browser, process.argv[2], 1000);
    await run(browser, "src/features/history.js", 1000);
  }
} finally {
  await browser.close();
}
