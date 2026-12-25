import test from "node:test";
import assert from "node:assert/strict";
import { createMorphTween, MORPH_MS } from "../../src/engine/tween.js";

/**
 * These are the behaviour tests the source assertions cannot replace: the value a
 * reverse starts from, whether the previous loop stops, and what the glyph looks
 * like half way. Each one drives the tween with a controllable clock.
 */

function harness({ scale = "", cse = null } = {}) {
  const pending = new Map();
  let serial = 0;
  let clock = 0;
  const scheduled = [];
  const env = {
    requestAnimationFrame(fn) {
      pending.set(++serial, fn);
      return serial;
    },
    cancelAnimationFrame(id) {
      pending.delete(id);
    },
    performance: { now: () => clock },
    getComputedStyle: () => ({ getPropertyValue: () => scale }),
  };
  const api = createMorphTween({ env, cse });
  return {
    api,
    scheduled,
    pending,
    advance(ms) {
      clock += ms;
      const batch = [...pending.entries()];
      pending.clear();
      for (const [, fn] of batch) fn();
    },
  };
}

const record = () => {
  const seen = [];
  return { seen, apply: (t) => seen.push(t) };
};

test("a reverse continues from the shape on screen, not the old endpoint", () => {
  const h = harness();
  const target = {};
  const r = record();
  h.api.to(target, r.apply, 0, 1);
  h.advance(MORPH_MS / 2);
  const live = r.seen[r.seen.length - 1];
  // An out-curve is already most of the way at the half-way point; what matters is
  // that the value is genuinely between the two endpoints and not resting on one.
  assert.ok(live > 0 && live < 1, `mid-flight is ${live.toFixed(3)}`);
  assert.notEqual(live, 0);
  assert.notEqual(live, 1);

  r.seen.length = 0;
  h.api.to(target, r.apply, 1, 0);
  assert.equal(r.seen[0], live, "the reverse starts where the screen is");
  h.advance(16);
  // A retarget keeps the velocity the glyph already had, so one frame later it is
  // still near the shape on screen — it has not jumped to either endpoint.
  const near = r.seen[r.seen.length - 1];
  assert.ok(Math.abs(near - live) < 0.12, `one frame moved it to ${near.toFixed(3)}`);
  h.advance(MORPH_MS * 3);
  assert.equal(r.seen[r.seen.length - 1], 0, "and it does reach the new target");
});

test("starting a tween cancels the one already running", () => {
  const h = harness();
  const target = {};
  const r = record();
  h.api.to(target, r.apply, 0, 1);
  assert.equal(h.pending.size, 1, "one frame is in flight");
  h.api.to(target, r.apply, 1, 0);
  assert.equal(h.pending.size, 1, "the old loop was replaced, not added to");
  h.advance(16);
  assert.equal(h.pending.size, 1, "still exactly one loop after a frame");
});

test("an interrupted tween settles on the new target", () => {
  const h = harness();
  const target = {};
  const r = record();
  h.api.to(target, r.apply, 0, 1);
  h.advance(30);
  h.api.to(target, r.apply, r.seen[r.seen.length - 1], 0);
  h.advance(MORPH_MS * 2);
  assert.equal(r.seen[r.seen.length - 1], 0, "it ends on the new target");
  assert.equal(h.pending.size, 0, "and the loop is released");
  assert.equal(h.api.current(target), null, "no value is left in flight");
});

test("reduced motion snaps instead of animating", () => {
  const h = harness();
  const r = record();
  h.api.to({}, r.apply, 0, 1, { reduced: true });
  assert.deepEqual(r.seen, [1]);
  assert.equal(h.pending.size, 0, "no frame was scheduled");
});

test("the suite's motion scale reaches the glyph", () => {
  // The token is a duration multiplier, exactly as the stylesheet uses it:
  // `--motion: 0.5` halves every transition and `--motion: 2` doubles it.
  const quick = harness({ scale: "0.5" });
  const q = record();
  quick.api.to({}, q.apply, 0, 1);
  quick.advance(MORPH_MS);
  assert.equal(q.seen[q.seen.length - 1], 1, "a smaller scale settles sooner");

  const slow = harness({ scale: "2" });
  const s = record();
  slow.api.to({}, s.apply, 0, 1);
  slow.advance(MORPH_MS);
  assert.ok(s.seen[s.seen.length - 1] < 1, "still travelling at 190 ms when --motion is 2");
  slow.advance(MORPH_MS);
  assert.equal(s.seen[s.seen.length - 1], 1, "settles at twice the duration");
});

test("the shared scheduler owns the frame when it can take one", () => {
  const frames = new Map();
  let serial = 0;
  const cse = {
    schedule(fn) {
      frames.set(++serial, fn);
      return serial;
    },
    cancel(id) {
      frames.delete(id);
    },
  };
  const h = harness({ cse });
  const r = record();
  h.api.to({}, r.apply, 0, 1);
  assert.equal(h.pending.size, 0, "no private rAF loop was started");
  assert.equal(frames.size, 1, "the shared scheduler holds the frame");
  h.advance(MORPH_MS);
  const step = [...frames.values()][0];
  frames.clear();
  step();
  assert.ok(r.seen[r.seen.length - 1] > 0, "the shared frame drove the tween");
});

test("dispose releases every in-flight tween", () => {
  const h = harness();
  const r = record();
  const a = {};
  const b = {};
  h.api.to(a, r.apply, 0, 1);
  h.api.to(b, r.apply, 0, 1);
  h.api.dispose();
  assert.equal(h.pending.size, 0, "both loops are gone");
  const before = r.seen.length;
  h.advance(MORPH_MS);
  assert.equal(r.seen.length, before, "nothing is applied after disposal");
});

test("a callback that starts another tween retires the one it interrupted", () => {
  const h = harness();
  const target = {};
  const seen = [];
  let reentered = false;
  const apply = (t) => {
    seen.push(t);
    if (reentered) return;
    reentered = true;
    // A morph that fires another morph on the same element while it is applying
    // its first frame — the shape write triggers the state change that reverses it.
    h.api.to(target, apply, t, 0.5);
  };
  h.api.to(target, apply, 0, 1);
  assert.equal(h.pending.size, 1, "only the newer tween holds a frame");
  h.advance(MORPH_MS * 2);
  assert.equal(h.pending.size, 0, "and it settles");
  assert.ok(
    seen.every((v) => v <= 0.5),
    `the retired tween wrote again: ${seen.map((v) => v.toFixed(3)).join(", ")}`,
  );
  assert.equal(seen[seen.length - 1], 0.5, "the newer target wins");
});

test("a frame queued before dispose cannot write or re-arm", () => {
  const h = harness();
  const r = record();
  h.api.to({}, r.apply, 0, 1);
  const queued = [...h.pending.values()][0];
  h.api.dispose();
  // The scheduler had already taken the frame; run it by hand.
  h.pending.clear();
  queued();
  assert.equal(r.seen.length, 1, "nothing is applied after disposal");
  assert.equal(h.pending.size, 0, "and no frame is armed again");
  const before = r.seen.length;
  h.api.to({}, r.apply, 0, 1);
  assert.equal(r.seen.length, before, "a tween started after dispose writes nothing");
  assert.equal(h.pending.size, 0, "and arms no frame");
});

test("the last frame lands exactly on the target", () => {
  const h = harness();
  const r = record();
  h.api.to({}, r.apply, 0.1, 0.7);
  h.advance(MORPH_MS * 3);
  assert.equal(r.seen[r.seen.length - 1], 0.7, "not a hair short of the shape");
});

test("a retarget starts with the velocity the glyph already had", () => {
  const h = harness();
  const target = {};
  const r = record();
  h.api.to(target, r.apply, 0, 1);
  // Far enough in that the speed is well inside the distance the reverse has to
  // travel, so the clamp below does not bind and the seam is exactly continuous.
  h.advance(MORPH_MS * 0.8);
  const live = h.api.current(target);
  const k = 0.8;
  const speed = (3 * (1 - k) * (1 - k)) / MORPH_MS; // the out-curve's derivative
  r.seen.length = 0;
  h.api.to(target, r.apply, 1, 0);
  // One millisecond, because the curve has to turn around within the frame: what
  // is being checked is the slope at the seam, not the distance it covers.
  h.advance(1);
  const moved = r.seen[r.seen.length - 1] - live;
  assert.ok(
    Math.abs(moved - speed) < 0.0002,
    `first frame moved ${moved.toFixed(6)}, inherited speed would move ${speed.toFixed(6)}`,
  );
  h.advance(MORPH_MS * 3);
  assert.equal(r.seen[r.seen.length - 1], 0, "and it still lands on the new target");
});

test("a fast reverse turns around instead of stopping dead", () => {
  const h = harness();
  const target = {};
  const r = record();
  h.api.to(target, r.apply, 0, 1);
  h.advance(30);
  const live = h.api.current(target);
  assert.ok(live > 0 && live < 1);
  r.seen.length = 0;
  h.api.to(target, r.apply, 1, 0);
  h.advance(8);
  const carried = r.seen[r.seen.length - 1];
  // Velocity is continuous, so the glyph is still travelling the way it was going
  // and has not started back yet — which is what a restart from rest would do.
  assert.ok(carried > live, `carried ${carried.toFixed(4)} vs live ${live.toFixed(4)}`);
  h.advance(MORPH_MS * 3);
  assert.equal(r.seen[r.seen.length - 1], 0, "and it still lands on the new target");
});

test("a callback that starts a tween from the landing frame keeps its own job", () => {
  const h = harness();
  const target = {};
  const seen = [];
  let armed = false;
  const apply = (t) => {
    seen.push(t);
    // The shape lands, and the write that lands it is what triggers the next morph.
    if (!armed && t === 1) {
      armed = true;
      h.api.to(target, apply, t, 0.25);
    }
  };
  h.api.to(target, apply, 0, 1);
  h.advance(MORPH_MS);
  assert.equal(armed, true, "the landing frame ran");
  assert.equal(h.pending.size, 1, "the tween started from the landing frame still holds a frame");
  h.advance(MORPH_MS * 3);
  assert.equal(h.pending.size, 0, "and it settles");
  assert.equal(seen[seen.length - 1], 0.25, "the newer target wins");
});

test("the carried speed cannot throw the value past the travel it has left", () => {
  const h = harness();
  const target = {};
  const r = record();
  h.api.to(target, r.apply, 0, 1);
  h.advance(8);
  r.seen.length = 0;
  h.api.to(target, r.apply, 1, 0);
  for (let i = 0; i < 40; i++) h.advance(6);
  const peak = Math.max(...r.seen);
  assert.ok(peak <= 1, `overshot to ${peak.toFixed(4)}`);
  assert.equal(r.seen[r.seen.length - 1], 0);
});
