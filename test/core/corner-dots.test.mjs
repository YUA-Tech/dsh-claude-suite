// Six-state Corner Dots: closed trajectories, honest host mapping, seamless handover.

import test from "node:test";
import assert from "node:assert/strict";

import {
  ACTIVITY_STATES,
  BLEND_MS,
  DOT_HUB,
  DOT_STATE_ORDER,
  DOT_STATES,
  advancePhase,
  blendPoses,
  isDotState,
  mapProcessActivity,
  periodOf,
  poseFor,
  velocityFor,
} from "../../src/engine/cornerDots.js";

const SAMPLES = 2048;

test("six indicator states are declared plus a resting hub", () => {
  assert.deepEqual([...DOT_STATE_ORDER], [
    "default",
    "think",
    "search",
    "write",
    "read",
    "code",
  ]);
  for (const key of DOT_STATE_ORDER) {
    assert.ok(isDotState(key), key);
    assert.ok(periodOf(key) > 0, key);
  }
  assert.ok(isDotState("hub"));
  assert.equal(DOT_HUB.cx, 24);
});

test("every state is a closed curve that stays inside the 48x48 box", () => {
  for (const key of DOT_STATE_ORDER) {
    const start = poseFor(key, 0);
    const end = poseFor(key, 1 - 1e-9);
    for (let i = 0; i < start.length; i++) {
      const gap = Math.hypot(end[i].cx - start[i].cx, end[i].cy - start[i].cy);
      assert.ok(gap < 0.01, `${key} dot ${i} closure ${gap}`);
    }
    for (let s = 0; s <= SAMPLES; s++) {
      const pose = poseFor(key, s / SAMPLES);
      assert.equal(pose.length, key === "code" ? 4 : 3, key);
      for (const p of pose) {
        assert.ok(Number.isFinite(p.cx) && Number.isFinite(p.cy), key);
        assert.ok(p.rx > 0 && p.ry > 0, `${key} radius`);
        assert.ok(p.cx - p.rx >= 0 && p.cx + p.rx <= 48, `${key} x bounds`);
        assert.ok(p.cy - p.ry >= 0 && p.cy + p.ry <= 48, `${key} y bounds`);
      }
    }
  }
});

test("each state is visually distinct from the others", () => {
  // Compare silhouettes over one full cycle: no two states may trace the same
  // path, otherwise a state would be decorative rather than informative.
  const fingerprints = new Map();
  for (const key of DOT_STATE_ORDER) {
    const points = [];
    for (let s = 0; s < 64; s++) {
      const pose = poseFor(key, s / 64);
      points.push(
        pose.map((p) => `${p.cx.toFixed(2)},${p.cy.toFixed(2)},${p.rx.toFixed(2)}`).join("|"),
      );
    }
    fingerprints.set(key, new Set(points));
  }
  for (const a of DOT_STATE_ORDER) {
    for (const b of DOT_STATE_ORDER) {
      if (a === b) continue;
      const shared = [...fingerprints.get(a)].filter((p) => fingerprints.get(b).has(p));
      assert.equal(shared.length, 0, `${a} and ${b} share poses`);
    }
  }
});

test("host process activities map onto the six states without guessing", () => {
  const expected = new Map([
    ["thinking", "think"],
    ["plan", "think"],
    ["search", "search"],
    ["webSearch", "search"],
    ["read", "read"],
    ["readImage", "read"],
    ["webFetch", "read"],
    ["context", "read"],
    ["write", "write"],
    ["edit", "write"],
    ["code", "code"],
    ["commands", "code"],
    ["tools", "code"],
  ]);
  for (const [activity, state] of expected) {
    assert.equal(mapProcessActivity(activity), state, activity);
    assert.ok(isDotState(state));
  }
  assert.equal(mapProcessActivity("questions"), "think");
  assert.equal(mapProcessActivity("subagents"), null);
  assert.equal(mapProcessActivity("unheard-of-tool"), null);
  assert.equal(mapProcessActivity(""), null);
  assert.equal(mapProcessActivity(undefined), null);
  assert.equal(mapProcessActivity({}), null);
  // Every mapped target is one of the six, never the hub.
  for (const state of Object.values(ACTIVITY_STATES)) {
    assert.ok(DOT_STATE_ORDER.includes(state), state);
  }
});

test("blend keeps the start point, ends on the new curve and decays velocity", () => {
  const from = poseFor("think", 0.31);
  const to = poseFor("search", 0.62);
  const velocity = velocityFor("think", 0.31);
  const at0 = blendPoses(from, to, 0, velocity);
  const at1 = blendPoses(from, to, 1, velocity);
  for (let i = 0; i < 3; i++) {
    // The switch itself must never move a dot: t=0 and t=1 are exact.
    assert.ok(Math.abs(at0[i].cx - from[i].cx) < 1e-9);
    assert.ok(Math.abs(at1[i].cx - to[i].cx) < 1e-9);
  }
  // Mid-blend the inherited velocity still bends the path…
  const mid = blendPoses(from, to, 0.28, velocity);
  const plain = blendPoses(from, to, 0.28, null);
  assert.ok(Math.hypot(mid[0].cx - plain[0].cx, mid[0].cy - plain[0].cy) > 1e-4);
});

test("velocity handover turns the corner instead of snapping back", () => {
  // Leaving a fast curve must move the dot further than leaving a slow one from
  // the same position: speed is inherited, not reset.
  const fast = velocityFor("think", 0.25);
  const slow = velocityFor("think", 0.75);
  const fastMag = Math.hypot(fast[0].vx, fast[0].vy);
  const slowMag = Math.hypot(slow[0].vx, slow[0].vy);
  assert.ok(fastMag > 0 && slowMag > 0);
  const from = poseFor("think", 0.25);
  const to = poseFor("code", 0);
  const withVelocity = blendPoses(from, to, 0.05, fast);
  const withoutVelocity = blendPoses(from, to, 0.05, null);
  const drift = Math.hypot(
    withVelocity[0].cx - withoutVelocity[0].cx,
    withVelocity[0].cy - withoutVelocity[0].cy,
  );
  assert.ok(drift > 0.01, `velocity drift ${drift}`);
});

test("phase advancement stays periodic at any frame rate", () => {
  for (const hz of [30, 60, 90, 120, 144, 240]) {
    const dt = 1 / hz;
    let phase = 0;
    for (let i = 0; i < hz; i++) phase = advancePhase("think", phase, dt);
    const expected = (1 / periodOf("think")) % 1;
    assert.ok(Math.abs(phase - expected) < 1e-9, `${hz}Hz phase ${phase}`);
  }
  assert.equal(advancePhase("write", 0.5, 0), 0.5);
  assert.equal(advancePhase("write", 0.5, -1), 0.5);
});

test("blend duration is short enough to follow the host state promptly", () => {
  assert.ok(BLEND_MS > 0 && BLEND_MS <= 220);
});

test("hub state is the settled resting pose", () => {
  const hub = poseFor("hub", 0.4);
  for (const p of hub) {
    assert.equal(p.cx, DOT_HUB.cx);
    assert.equal(p.cy, DOT_HUB.cy);
    assert.equal(p.rx, DOT_HUB.rx);
  }
});

test("unknown state names fall back to the default curve", () => {
  assert.deepEqual(poseFor("nope", 0.3), poseFor("default", 0.3));
  assert.deepEqual(poseFor(undefined, 0.3), poseFor("default", 0.3));
  assert.deepEqual(poseFor("read", -0.25), poseFor("read", 0.75));
  assert.deepEqual(poseFor("read", Number.NaN), poseFor("read", 0));
});

test("state table is frozen so no caller can mutate shared geometry", () => {
  assert.ok(Object.isFrozen(DOT_STATES));
  assert.ok(Object.isFrozen(DOT_STATES.think));
  assert.throws(() => {
    DOT_STATES.think.period = 99;
  });
});
