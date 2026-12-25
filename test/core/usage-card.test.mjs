import test from "node:test";
import assert from "node:assert/strict";
import { El, createSandbox, settle, seedLedger } from "../helpers/usage-sandbox.mjs";

test("legacy settings leave usage totals and calendar intact without billing controls", async () => {
  const harness = createSandbox({
    ...seedLedger(),
    "claudeSuiteUsageBudget:v1": JSON.stringify({ day: 1000, week: 0, month: 0 }),
  });
  try {
    await settle();
    harness.store.publishRows([
      {
        id: "alpha",
        updatedAt: Date.now(),
        displayTitle: "重构会话",
        tokens: 600,
        messages: 12,
        model: "deepseek-chat",
      },
      {
        id: "beta",
        updatedAt: Date.now(),
        displayTitle: "调研会话",
        tokens: 320,
        messages: 4,
        model: "",
      },
    ]);
    await settle();

    const body = harness.doc.body.querySelector(".csb-usage-body");
    assert.ok(body, "the card body has to mount on the host headline");
    assert.ok(body.querySelector(".csb-usage-stats"));
    assert.ok(body.querySelector(".csb-usage-calendar"));
    assert.equal(body.querySelector(".csb-usage-ledger"), null);
    assert.equal(harness.doc.body.querySelector(".csb-usage-pill-alert"), null);
    assert.equal(JSON.parse(harness.storageMap.get("claudeSuiteUsageBudget:v1")).day,1000);
    assert.ok(harness.storageMap.has("claudeSuiteTokenLedger"));
    assert.deepEqual(harness.downloads, []);
    assert.deepEqual(harness.errors, []);
  } finally {
    harness.dispose();
  }
});

test("usage card follows one slide, ignores intermediate resize and settles",async()=>{
  const h=createSandbox(seedLedger());
  try {
    await settle();
    const card=h.doc.body.querySelector(".csb-usage");
    h.pane.setAttribute("data-conversation-scroll","");
    const moves=[];
    card.animate=(frames,opts)=>{
      const a=El.prototype.animate.call(card,frames,opts);
      if(opts.id==="cs-usage-rail") moves.push(a);
      return a;
    };
    const timing={duration:340,easing:"ease"};
    h.win.dispatchEvent(new CustomEvent("cs-rail-slide-start",{detail:{frame:h.doc.body,timing}}));
    assert.equal(moves.length,1);
    assert.equal(moves[0].options.duration,340);
    const x=card.style.getPropertyValue("left");
    h.pane.setRect({left:56,top:0,width:1164,height:800});
    h.win.dispatchEvent(new Event("resize"));
    await settle(2);
    assert.equal(card.style.getPropertyValue("left"),x);
    h.win.dispatchEvent(new Event("cs-rail-slide-end"));
    await settle();
    assert.equal(moves[0].playState,"idle");
    assert.notEqual(card.style.getPropertyValue("left"),x);
    assert.deepEqual(h.errors,[]);
  } finally {h.dispose()}
});

test("rapid disclosure reversals keep heatmap controls and content in sync",async()=>{
  const h=createSandbox(seedLedger());
  try {
    await settle();
    const card=h.doc.body.querySelector(".csb-usage");
    h.store.publishRows([{id:"sample",updatedAt:Date.now(),tokens:320,messages:4,model:""}]);
    await settle();
    const toggle=card.querySelector(".csb-usage-collapse");
    const body=card.querySelector(".csb-usage-body-wrap");
    const tabs=card.querySelector(".csb-usage-tabs");
    const calendar=card.querySelector(".csb-usage-calendar");
    assert.ok(calendar);
    for(let n=0;n<10;n++){
      toggle.dispatch("click",{stopPropagation(){}});
      const closed=n%2===0;
      assert.equal(card.classList.contains("is-collapsed"),closed);
      assert.equal(toggle.getAttribute("aria-expanded"),String(!closed));
      assert.equal(body.inert,closed);
      assert.equal(tabs.inert,closed);
      assert.equal(card.querySelector(".csb-usage-calendar"),calendar);
    }
    assert.deepEqual(h.errors,[]);
  } finally {h.dispose()}
});


test("a storage failure appears on the mounted usage card", async () => {
  const harness = createSandbox();
  try {
    harness.win.localStorage.getItem = () => {throw Error("storage disabled")};
    harness.store.publishRows([{id:"a", updatedAt:Date.now(), tokens:10, messages:1}]);
    await settle();
    const notice = harness.doc.body.querySelector(".csb-usage-warning");
    assert.equal(notice.hidden,false);
    assert.match(notice.textContent,/读取失败|Cannot read/);
  } finally {harness.dispose()}
});

test("quota errors are visible in the card until a retry succeeds", async () => {
  const harness = createSandbox();
  try {
    const storage = harness.win.localStorage;
    const write = storage.setItem;
    harness.store.publishRows([{id:"quota",updatedAt:Date.now(),tokens:10,messages:1}]);
    await settle();
    storage.setItem = () => {throw Error("full")};
    harness.store.emitNativeUsage("quota",100);
    const notice = harness.doc.body.querySelector(".csb-usage-warning");
    for (let n=0;n<300 && notice.hidden;n++) await settle(1);
    assert.equal(notice.hidden,false);
    assert.match(notice.textContent,/写入失败|could not be saved/);
    storage.setItem = write;
    for (let n=0;n<250 && !notice.hidden;n++) await settle(1);
    assert.equal(notice.hidden,true);
  } finally {harness.dispose()}
});
