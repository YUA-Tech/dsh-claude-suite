import test from "node:test";
import assert from "node:assert/strict";
import initBlockers from "../../src/usage/blockers.js";
import initCalendar from "../../src/usage/calendar.js";
import { El, createSandbox, settle, seedLedger } from "../helpers/usage-sandbox.mjs";

const blockers = initBlockers({ liveUiElement: () => true });
const { planUsageLayout, readUsageLayoutState } = blockers;

// A pane whose only obstacle is a composer below the headline. `room` is the
// free height between the card's top edge and the composer.
function scene(room, extra = {}) {
  const bounds = { left: 100, top: 20, right: 1300, bottom: 900 };
  const headline = { left: 500, right: 900, top: 20, bottom: 60 };
  const composer = {
    left: 100,
    right: 1300,
    top: bounds.top + room + 8,
    bottom: 880,
  };
  return { bounds, headline, content: [composer], overlays: [], ...extra };
}

const usageRow = (id, at = Date.now()) => ({
  id,
  updatedAt: at,
  displayTitle: "会话 " + id,
  tokens: 320,
  messages: 4,
  model: "",
});

test("layout modes keep their size while the free height wobbles at a threshold", () => {
  const first = planUsageLayout(scene(300));
  assert.equal(first.mode, "full");
  // Fresh entry needs the whole threshold, an established mode does not.
  assert.equal(planUsageLayout(scene(272)).mode, "compact");
  assert.equal(planUsageLayout(scene(272), undefined).mode, "compact");
  const kept = planUsageLayout({ ...scene(272), previous: { mode: "full" } });
  assert.equal(kept.mode, "full", "a 6px dip must not shrink an open full card");
  const gone = planUsageLayout({ ...scene(240), previous: { mode: "full" } });
  assert.notEqual(gone.mode, "full", "a real shrink still leaves full mode");

  const compact = planUsageLayout({ ...scene(188), previous: { mode: "compact" } });
  assert.equal(compact.mode, "compact");
  assert.notEqual(
    planUsageLayout({ ...scene(150), previous: { mode: "compact" } }).mode,
    "compact",
  );
});

test("an open mini popup survives a small dip in free height", () => {
  const base = { ...scene(60), expanded: true };
  // Narrow the pane so only the mini pill fits beside the composer.
  base.bounds = { left: 100, top: 20, right: 400, bottom: 900 };
  base.content = [{ left: 100, right: 400, top: 20 + 112 + 8, bottom: 880 }];
  const enter = planUsageLayout(base);
  assert.equal(enter.mode, "mini");
  assert.notEqual(enter.expanded, true, "112px is below the entry threshold");
  const kept = planUsageLayout({ ...base, previous: { mode: "mini", expanded: true } });
  assert.equal(kept.expanded, true, "an open popup is not slammed shut by a 2px dip");
});

test("hysteresis is bounded: no previous state means the strict thresholds", () => {
  for (const room of [277, 278, 279]) {
    const plan = planUsageLayout(scene(room));
    assert.equal(plan.mode, room >= 278 ? "full" : "compact");
  }
});

test("scroll threshold has a dead band so the card does not flicker at the edge", () => {
  const pane = { scrollTop: 6 };
  const headline = { closest: (selector) => (/conversation-scroll/.test(selector) ? pane : null) };
  const env = {
    innerWidth: 1440,
    innerHeight: 900,
    visualViewport: null,
    getComputedStyle: () => ({ visibility: "visible" }),
  };
  const sources = { nav: null, blockers: [], hasDrawer: false };
  const read = (wasScrolled) => readUsageLayoutState(env, headline, 0, sources, wasScrolled);
  assert.equal(read(false).scrolled, false, "6px is under the hide threshold");
  pane.scrollTop = 9;
  assert.equal(read(false).scrolled, true);
  pane.scrollTop = 6;
  assert.equal(read(true).scrolled, true, "stays hidden inside the dead band");
  pane.scrollTop = 2;
  assert.equal(read(true).scrolled, false, "comes back once the pane is near the top");
});

test("a transient empty session list does not tear the heatmap down", async () => {
  const h = createSandbox(seedLedger());
  try {
    await settle();
    h.store.publishRows([usageRow("a"), usageRow("b")]);
    await settle();
    const card = h.doc.body.querySelector(".csb-usage");
    const heat = card.querySelector(".csb-usage-heat");
    assert.ok(heat, "heatmap mounts once rows exist");
    const cells = card.querySelectorAll(".csb-usage-cell").length;
    assert.ok(cells > 7);

    // Sidebar remount / list reload publishes [] and then the rows again.
    h.store.publishRows([]);
    await settle(8);
    assert.ok(card.querySelector(".csb-usage-heat") === heat, "no teardown inside the grace window");
    assert.equal(card.querySelector(".csb-usage-body").classList.contains("is-empty"), false);
    h.store.publishRows([usageRow("a"), usageRow("b")]);
    await settle();
    assert.ok(card.querySelector(".csb-usage-heat") === heat, "same grid node comes back, nothing rebuilt");
    assert.equal(card.querySelectorAll(".csb-usage-cell").length, cells);
    assert.deepEqual(h.errors, []);
  } finally {
    h.dispose();
  }
});

test("a list that stays empty still ends in the empty state", async () => {
  const h = createSandbox(seedLedger());
  try {
    await settle();
    h.store.publishRows([usageRow("a")]);
    await settle();
    const card = h.doc.body.querySelector(".csb-usage");
    assert.ok(card.querySelector(".csb-usage-heat"));
    h.store.publishRows([]);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.ok(!card.querySelector(".csb-usage-heat"));
    assert.equal(card.querySelector(".csb-usage-body").classList.contains("is-empty"), true);
    h.store.publishRows([usageRow("a")]);
    await settle();
    assert.ok(card.querySelector(".csb-usage-heat"), "data coming back rebuilds the grid");
    assert.deepEqual(h.errors, []);
  } finally {
    h.dispose();
  }
});

const fire = (doc, type) => {
  for (const listener of [...(doc._listeners.get(type) ?? [])]) listener({ type, target: doc });
};

test("losing the title anchor for a moment hides the card without destroying it", async () => {
  const h = createSandbox(seedLedger());
  try {
    await settle();
    h.store.publishRows([usageRow("a")]);
    await settle();
    const card = h.doc.body.querySelector(".csb-usage");
    const heat = card.querySelector(".csb-usage-heat");
    assert.ok(card && heat);
    const headline = h.pane.children[0];
    const titleGroup = headline.children[0];
    headline.replaceChildren();
    fire(h.doc, "claude-suite:cascade");
    await settle(4);
    assert.equal(card.isConnected, true, "card survives a short anchor gap");
    assert.equal(card.classList.contains("is-hidden"), true, "but it is not left floating over foreign content");
    assert.equal(card.inert, true);

    headline.append(titleGroup);
    fire(h.doc, "claude-suite:cascade");
    await settle(6);
    assert.ok(h.doc.body.querySelector(".csb-usage") === card, "the same card element is reused");
    assert.ok(card.querySelector(".csb-usage-heat") === heat);
    assert.equal(card.classList.contains("is-hidden"), false, "and it is shown again");
    assert.equal(card.inert, false);
    assert.deepEqual(h.errors, []);
  } finally {
    h.dispose();
  }
});

test("a title that never comes back finally removes the card", async () => {
  const h = createSandbox(seedLedger());
  try {
    await settle();
    h.store.publishRows([usageRow("a")]);
    await settle();
    const card = h.doc.body.querySelector(".csb-usage");
    assert.ok(card);
    h.pane.children[0].replaceChildren();
    fire(h.doc, "claude-suite:cascade");
    await new Promise((resolve) => setTimeout(resolve, 900));
    assert.equal(card.isConnected, false);
    assert.ok(!h.doc.body.querySelector(".csb-usage"));
    assert.deepEqual(h.errors, []);
  } finally {
    h.dispose();
  }
});

test("the first range switch after midnight commits the new day before it measures", async () => {
  // The card only refreshes once a minute, so a click can land after midnight
  // while the grid still shows yesterday. The day shift must be applied silently
  // first; otherwise the range animation also replays the one-day shift as a
  // second, unrelated movement of the whole grid.
  const realNow = Date.now;
  const realRect = El.prototype.getBoundingClientRect;
  const h = createSandbox(seedLedger());
  try {
    await settle();
    h.store.publishRows([usageRow("a"), usageRow("b")]);
    await settle();
    const card = h.doc.body.querySelector(".csb-usage");
    const today = () => card.querySelector(".csb-usage-cell.is-today")?.dataset.day;
    const before = Number(today());
    assert.ok(before > 0, "grid shows a today cell");

    const start = realNow.call(Date);
    Date.now = () => start + 24 * 3600 * 1000 + 5000;
    assert.equal(Number(today()), before, "grid still shows yesterday until something refreshes it");

    let measured;
    El.prototype.getBoundingClientRect = function () {
      if (measured === undefined) measured = today();
      return realRect.call(this);
    };
    const tabs = card.querySelectorAll(".csb-usage-tabs button");
    tabs[1].dispatch("click", { stopPropagation() {} });
    await settle();

    assert.equal(Number(measured), before + 1, "the animation start is measured on the new day's layout");
    assert.equal(Number(today()), before + 1);
    assert.deepEqual(h.errors, []);
  } finally {
    Date.now = realNow;
    El.prototype.getBoundingClientRect = realRect;
    h.dispose();
  }
});

test("a day change redraws the grid by itself, without any interaction", async () => {
  const realNow = Date.now;
  const realSet = globalThis.setTimeout;
  const start = new Date();
  start.setHours(23, 59, 58, 0);
  const t0 = start.getTime();
  let offset = 0;
  Date.now = () => t0 + offset;
  let midnight = null;
  globalThis.setTimeout = (fn, ms, ...args) => {
    if (ms === 2050) return (midnight = fn), 0;
    return realSet(fn, ms, ...args);
  };
  const h = createSandbox(seedLedger());
  try {
    await settle();
    h.store.publishRows([usageRow("a"), usageRow("b")]);
    await settle();
    const card = h.doc.body.querySelector(".csb-usage");
    const today = () => Number(card.querySelector(".csb-usage-cell.is-today")?.dataset.day);
    const before = today();
    assert.ok(before > 0 && typeof midnight === "function", "a one-shot timer waits for the next midnight");

    offset = 3000;
    midnight();
    await settle();
    assert.equal(today(), before + 1, "grid moved to the new day with no click or poll");
    assert.deepEqual(h.errors, []);
  } finally {
    Date.now = realNow;
    globalThis.setTimeout = realSet;
    h.dispose();
  }
});

test("a narrow popup shows fewer week columns instead of shrinking every cell", async () => {
  const h = createSandbox(seedLedger());
  try {
    await settle();
    h.store.publishRows([usageRow("a"), usageRow("b")]);
    await settle();
    const card = h.doc.body.querySelector(".csb-usage");
    const cols = () => card.querySelector(".csb-usage-months").style.getPropertyValue("--usage-cols");
    assert.equal(cols(), "18", "the collapsed pill keeps the full window");

    // The sandbox has no stylesheet, so supply the box model the CSS would give:
    // a 304px popup whose padding leaves only about 150px for the grid.
    const cs = h.win.getComputedStyle(card);
    cs.paddingLeft = cs.paddingRight = "70px";
    cs.setProperty("--usage-axis-w", "11px");
    cs.setProperty("--usage-axis-gap", "4px");
    cs.setProperty("--usage-gap", "2px");
    card.querySelector(".csb-usage-pill").dispatch("click", { stopPropagation() {} });
    await settle(3);
    assert.ok(card.classList.contains("is-popped"));

    const narrow = Number(cols());
    assert.ok(narrow < 18 && narrow >= 8, `columns shrink to fit (got ${narrow})`);
    assert.ok(card.querySelector(".csb-usage-caption").textContent.includes(String(narrow)), "the caption follows the visible weeks");
    assert.deepEqual(h.errors, []);
  } finally {
    h.dispose();
  }
});

test("week columns follow the grid width and never drop below the floor", () => {
  const { usageHeatWeeksFor, USAGE_HEAT_WEEKS, USAGE_HEAT_MIN_WEEKS } = initCalendar({ serialToMs: (d) => d * 864e5 });
  assert.equal(USAGE_HEAT_WEEKS, 18);
  // Real card geometries: full 304, compact 236 and the widest narrow popup all keep every week.
  assert.equal(usageHeatWeeksFor(304 - 32 - 19, 3), 18);
  assert.equal(usageHeatWeeksFor(236 - 20 - 15, 2), 18);
  // A 132px popup (the layout planner's minimum) keeps cells legible instead of ~4px.
  const narrow = usageHeatWeeksFor(132 - 18 - 13, 2);
  assert.ok(narrow >= USAGE_HEAT_MIN_WEEKS && narrow < 18, `got ${narrow}`);
  assert.ok((132 - 18 - 13 - (narrow - 1) * 2) / narrow >= 8, "every cell stays at least 8px");
  // Monotonic: a wider grid never shows fewer weeks.
  let last = 0;
  for (let w = 40; w <= 320; w += 4) {
    const weeks = usageHeatWeeksFor(w, 2);
    assert.ok(weeks >= last && weeks >= USAGE_HEAT_MIN_WEEKS && weeks <= 18);
    last = weeks;
  }
  // An unmeasured grid (hidden card, no layout yet) keeps the full window.
  assert.equal(usageHeatWeeksFor(0, 2), 18);
  assert.equal(usageHeatWeeksFor(Number.NaN, 2), 18);
});

test("focus finishes the current entrance without suppressing the next one", async () => {
  const h = createSandbox(seedLedger());
  try {
    await settle();
    h.store.publishRows([usageRow("a")]);
    await settle();
    const card = h.doc.body.querySelector(".csb-usage");
    const cascade = (value) => {
      if (value) h.pane.setAttribute("data-claude-cascade", value);
      else h.pane.removeAttribute("data-claude-cascade");
      fire(h.doc, "claude-suite:cascade");
      return card.getAttribute("data-claude-cascade");
    };
    assert.equal(cascade("first waiting"), "first waiting");
    card.focus();
    for (const listener of h.doc._listeners.get("focusin") ?? []) listener({target:card});
    assert.equal(card.getAttribute("data-claude-cascade"), null);
    card.blur();
    assert.equal(cascade("first"), null);
    cascade(null);
    assert.equal(cascade("return"), "return");
  } finally {
    h.dispose();
  }
});
