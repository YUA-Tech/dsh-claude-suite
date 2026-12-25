import test from "node:test";
import assert from "node:assert/strict";
import initCommon from "../../src/engine/common.js";
import initLedger from "../../src/usage/ledger.js";

const common = initCommon();
function storage() {
  const data = new Map();
  return {
    get length() {return data.size},
    key: i => [...data.keys()][i],
    getItem: key => data.get(key) ?? null,
    setItem: (key, val) => data.set(key, val),
  };
}
const make = db => initLedger(common).createTokenLedger(db);

test("write failure survives refresh until the pending journal is saved", () => {
  const db = storage(), events = [];
  const ledger = initLedger(common).createTokenLedger(db, null, null, issue => events.push(issue));
  ledger.record("a", 90);
  const write = db.setItem;
  db.setItem = () => {throw Error("quota")};
  assert.equal(ledger.save(),false);
  ledger.refresh();
  assert.deepEqual(events,["write"]);
  db.setItem = write;
  assert.equal(ledger.save(),true);
  assert.deepEqual(events,["write",null]);
  assert.equal(make(db).load().sessions.a.tok,90);
});

test("all time includes history beyond the rolling ledger and deduplicates cumulative totals", async () => {
  const {default:initStats} = await import("../../src/usage/stats.js");
  const ledger = initLedger(common);
  const today = ledger.daySerial(Date.now());
  const rows = [399,400].map(age => ({id:String(age), updatedAt:ledger.serialToMs(today-age), tokens:10, messages:1}));
  const stats = initStats(common, ledger, {USAGE_HEAT_WEEKS:16}).computeUsageStats(rows,0,{sessions:{},days:{}});
  assert.equal(stats.count,2);
  assert.equal(stats.tokens,20);
  assert.equal(stats.coverTotal,2);
  assert.equal(stats.windowStart,today-400);
  const {computeUsageStats} = initStats(common,ledger,{USAGE_HEAT_WEEKS:16});
  const data = {sessions:{recent:{tok:100}},days:{[today]:{tok:15,s:{recent:15}}}};
  rows.push({id:"recent",updatedAt:Date.now(),messages:1,tokens:100});
  const all = computeUsageStats(rows,0,data);
  assert.equal(all.tokens,120);
  assert.equal(all.todayTok,15);
  for (const range of [1,2]) {
    const short = computeUsageStats(rows,range,data);
    assert.equal(short.count,1);
    assert.equal(short.tokens,15);
  }
});


test("daily activity follows multi-day usage while session totals stay unique", async () => {
  const {default:initStats} = await import("../../src/usage/stats.js");
  const ledger = initLedger(common), now = Date.now(), today = ledger.daySerial(now);
  const {computeUsageStats} = initStats(common,ledger,{USAGE_HEAT_WEEKS:18});
  const rows = [{id:"a",updatedAt:now,messages:2,tokens:100}];
  const data = {sessions:{a:{tok:100}},days:{
    [today]:{tok:60,s:{a:60}},[today-1]:{tok:40,s:{a:40}},
    [today-31]:{tok:5,s:{missing:5}}
  }};
  for (const range of [0,1,2]) {
    const stats = computeUsageStats(rows,range,data,now);
    assert.deepEqual([stats.count,stats.days,stats.current,stats.tokens,stats.messages],
      [1,range ? 2 : 3,2,range ? 100 : 105,2]);
    assert.equal(stats.sessionsByDay.get(today-1)[0].tok,40);
    assert.equal(stats.sessionsByDay.get(today).length,1);
    assert.equal(stats.sessionsByDay.has(today-31),false);
  }
});

test("retained deleted sessions preserve token and session counts while clear zeroes heatmap", async () => {
  const { default: initStats } = await import("../../src/usage/stats.js");
  const ledgerMod = initLedger(common);
  const db = storage();
  db.removeItem = (key) => db.setItem(key, undefined);
  const realMap = new Map();
  const cleanDb = {
    get length() { return realMap.size; },
    key: (idx) => [...realMap.keys()][idx],
    getItem: (key) => realMap.has(key) ? realMap.get(key) : null,
    setItem: (key, val) => realMap.set(key, String(val)),
    removeItem: (key) => realMap.delete(key),
  };
  const ledger = ledgerMod.createTokenLedger(cleanDb);
  const now = Date.now();
  ledger.record("del-keep", 250);
  ledger.record("del-drop", 180);
  ledger.save();
  // Default delete removes both tokens and session record.
  assert.equal(ledger.forget("del-drop"), true);
  // Retained delete keeps tokens and session count even after leaving live rows.
  assert.equal(ledger.retain("del-keep"), true);
  const { computeUsageStats } = initStats(common, ledgerMod, { USAGE_HEAT_WEEKS: 18 });
  const retainedStats = computeUsageStats([], 0, ledger.load(), now);
  assert.equal(retainedStats.tokens, 250);
  assert.equal(retainedStats.count, 1);

  // One-click clear zeroes heatmap and ignores pre-clear historical rows.
  assert.equal(ledger.clear(), true);
  const clearedStats = computeUsageStats(
    [{ id: "old-live", updatedAt: now - 5000, tokens: 900, messages: 4 }],
    0,
    ledger.load(),
    now + 1000,
  );
  assert.equal(clearedStats.tokens, 0);
  assert.equal(clearedStats.count, 0);
  assert.equal(clearedStats.days, 0);
});

test("refresh excludes pending usage predating another tab's clear", () => {
  const db = storage(), stale = make(db);
  stale.record("old", 80);
  assert.equal(make(db).clear(), true);
  stale.refresh();
  assert.equal(stale.load().sessions.old, undefined);
});

test("retain cannot restore a stale snapshot after another tab clears", () => {
  const db = storage(), stale = make(db);
  stale.record("old", 80);
  stale.save();
  assert.equal(make(db).clear(), true);
  assert.equal(stale.retain("old"), false);
  assert.equal(make(db).load().sessions.old, undefined);
});

test("retention failure is reported without committing the retained flag", () => {
  const db = storage(), events = [];
  const ledger = initLedger(common).createTokenLedger(db, null, null, issue => events.push(issue));
  ledger.record("a", 35);
  ledger.save();
  const write = db.setItem;
  db.setItem = () => { throw Error("quota"); };
  assert.equal(ledger.retain("a"), false);
  assert.equal(ledger.load().sessions.a.retained, undefined);
  db.setItem = write;
  assert.equal(ledger.retain("a"), true);
  assert.equal(make(db).load().sessions.a.retained, true);
  assert.deepEqual(events, ["write", null]);
});

test("a new record in the same millisecond as clear survives reload", (t) => {
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const db = storage(), ledger = make(db);
  assert.equal(ledger.clear(), true);
  ledger.record("new", 11);
  ledger.save();
  assert.equal(make(db).load().sessions.new.tok, 11);
});

test("a later, larger total keeps the retained flag", () => {
  const db = storage();
  const first = make(db), other = make(db);
  first.record("a", 10);
  first.save();
  assert.equal(first.retain("a"), true);
  other.load();
  other.record("a", 20);
  other.save();
  assert.equal(other.load().sessions.a.retained, true);
  assert.ok(first.refresh() >= 0);
  assert.equal(first.load().sessions.a.tok, 20);
  assert.equal(first.load().sessions.a.retained, true);
});

test("retained deleted sessions count toward token coverage, mark dayline retained, and compact journals", async () => {
  const { default: initStats } = await import("../../src/usage/stats.js");
  const ledgerMod = initLedger(common);
  const map = new Map();
  const db = {
    get length() { return map.size; },
    key: (idx) => [...map.keys()][idx],
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => map.set(key, String(val)),
    removeItem: (key) => map.delete(key),
  };
  const now = Date.now();
  const today = ledgerMod.daySerial(now);
  const liveRows = new Map([["untracked", { id: "untracked", updatedAt: now, tokens: 120 }]]);
  const ledger = ledgerMod.createTokenLedger(db, (id) => liveRows.get(id));
  ledger.record("tracked", 200);
  ledger.save();
  assert.ok([...map.keys()].some((k) => k.startsWith("claudeSuiteTokenLedger:journal:v2:")));
  assert.equal(ledger.retain("tracked"), true);
  assert.equal([...map.keys()].some((k) => k.startsWith("claudeSuiteTokenLedger:journal:v2:")), false);
  assert.equal(ledger.retain("untracked"), true);

  const { computeUsageStats } = initStats(common, ledgerMod, { USAGE_HEAT_WEEKS: 18 });
  const stats = computeUsageStats([], 0, ledger.load(), now);
  assert.equal(stats.count, 2);
  assert.equal(stats.tokens, 320);
  assert.equal(stats.coverTapped, 2);
  assert.equal(stats.coverTotal, 2);
  const items = stats.sessionsByDay.get(today) || [];
  assert.equal(items.length, 2);
  assert.ok(items.every((item) => item.retained === true));
});
