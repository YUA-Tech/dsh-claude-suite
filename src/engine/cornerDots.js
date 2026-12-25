// Six-state parameterised dot trajectories for the Corner Dots indicator.
//
// All six states (`default`, `think`, `search`, `write`, `read`, `code`) are
// ported from SentaCraft/corner-dots (MIT) — see NOTICE.md. Each state is a
// closed parameterised curve in the 48x48 indicator box so that a state change
// can be blended in place without replacing nodes, restyling, or restarting.
//
// Everything here is pure: same inputs, same outputs, no DOM, no clock.

export const DOT_BOX = 48;
export const DOT_CENTER = DOT_BOX / 2;
export const DOT_MAX = 4;
export const BLEND_MS = 190;

const TAU = 2 * Math.PI;
const lp = (a, b, t) => (1 - t) * a + b * t;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

const mk = (cx, cy, rx, ry) => ({ cx, cy, rx, ry: ry ?? rx });

const HUB = mk(DOT_CENTER, DOT_CENTER, 4.1, 4.1);
const HIDDEN = mk(DOT_CENTER, DOT_CENTER, 0, 0);

// --- ported poses (SentaCraft/corner-dots, MIT) --------------------------

function defaultPose(u) {
  const x = 0.5 - 0.5 * Math.cos(TAU * u),
    w = x * x * (3 - 2 * x),
    r = lp(4.2, 2.85, w),
    d = lp(16.2, 11.2, w);
  return [
    mk(DOT_CENTER - d, DOT_CENTER, r),
    mk(DOT_CENTER, DOT_CENTER, lp(2.85, 4.15, w)),
    mk(DOT_CENTER + d, DOT_CENTER, r),
  ];
}

function thinkPose(u) {
  const h = u < 0.5 ? 0 : 1,
    i = (u * 2) % 1,
    o = 2.475 - TAU * (h + i - (0.383 * Math.sin(TAU * i)) / TAU),
    a = Math.sin(Math.PI * i) ** 2 * Math.exp(-0.5 * ((i - 0.365) / 0.182) ** 2),
    p = ((h === 0 ? -37.37 : 32.05) * Math.PI * a) / 180,
    sn = Math.sin(p),
    cs = Math.cos(p);
  return [0, 1, 2].map((S) => {
    const m = o + (S * TAU) / 3,
      M = 16.26 * Math.cos(m),
      b = 16.26 * Math.sin(m),
      v = -b * sn,
      y = 64.27 / (64.27 - b * cs);
    return mk(DOT_CENTER + M * y, DOT_CENTER + v * y, 3.62 * y);
  });
}

// Horizontal 3D depth carousel (3 hops per full lap, 0.6667s per hop).
function searchPose(u) {
  return [0, 2 / 3, 1 / 3].map((offset) => {
    const ang = TAU * (u + offset);
    const phase =
      ang +
      (Math.PI / 6) * (1 - Math.cos(ang)) +
      (Math.PI / (6 * Math.sqrt(3))) * Math.sin(ang);
    const depth = (1 - Math.sin(phase)) / 2;
    return mk(
      DOT_CENTER - 15.8 * Math.cos(phase),
      DOT_CENTER,
      4.15 - 2 * depth ** 3,
    );
  });
}

// Sequential double-hops with elliptical squash and stretch.
function writePose(u) {
  return [0, 1, 2].map((dotIdx) => {
    const baseX = 6.95 + 17.05 * dotIdx;
    const local = (u + 0.026 - dotIdx / 12 + 1) % 1;
    if (local < 0.686) {
      const first = local < 0.345;
      const ratio = first ? local / 0.345 : (local - 0.345) / 0.341;
      const arc = Math.sin(Math.PI * ratio);
      const squash = Math.max(
        0,
        first ? (ratio - 0.72) / 0.28 : (0.22 - ratio) / 0.22,
      );
      return mk(
        baseX,
        28.65 - (first ? 15.48 : 13.5) * Math.pow(arc, 1.35),
        4.34,
        4.34 + (first ? 1.29 : 1.24) * arc - 1.09 * squash * squash,
      );
    }
    return mk(baseX, 28.65, 4.34, 4.34);
  });
}

// Swings along three star axes (30°, 90°, -30°) with breathing radii.
function readPose(u) {
  return [30, 90, -30].map((deg, dotIdx) => {
    const ang = TAU * (u + 0.67 - dotIdx / 6);
    const swing = Math.sin(ang);
    const rad = (deg * Math.PI) / 180;
    const radius = 0.7 + 4.18 * Math.abs(Math.sin(ang + 0.134));
    return mk(
      DOT_CENTER + 15.24 * swing * Math.cos(rad),
      DOT_CENTER + 15.24 * swing * Math.sin(rad),
      radius,
    );
  });
}

const CODE_CORNERS = [
  [-11.73, -11.9],
  [11.73, -11.9],
  [11.73, 11.9],
  [-11.73, 11.9],
];

// Four dots swapping diagonally across the corners of a square.
function codePose(u) {
  const step = Math.floor(u * 4);
  const local = clamp01(u * 4 - step);
  const ease = local * local * local * (local * (6 * local - 15) + 10);
  return CODE_CORNERS.map(([baseX, baseY], dotIdx) => {
    const parity = dotIdx % 2;
    const flip = Math.floor((step + 1 - parity) / 2) % 2 === 1 ? -1 : 1;
    const curX = baseX * flip;
    const curY = baseY * flip;
    const rot = step % 2 === parity ? Math.PI * ease : 0;
    const dir = parity === 0 ? -1 : 1;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    return mk(
      DOT_CENTER + curX * cosR - dir * 0.1 * curY * sinR,
      DOT_CENTER + curY * cosR + dir * 0.81 * curX * sinR,
      4.4 + 0.34 * sinR * sinR,
    );
  });
}

// --- state table ---------------------------------------------------------

export const DOT_STATES = Object.freeze({
  default: Object.freeze({ key: "default", period: 1.3333, eval: defaultPose }),
  think: Object.freeze({ key: "think", period: 3.6667, eval: thinkPose }),
  search: Object.freeze({ key: "search", period: 2.0, eval: searchPose }),
  write: Object.freeze({ key: "write", period: 2.0, eval: writePose }),
  read: Object.freeze({ key: "read", period: 2.0, eval: readPose }),
  code: Object.freeze({ key: "code", period: 2.5, eval: codePose }),
  hub: Object.freeze({ key: "hub", period: 1, eval: () => [HUB, HUB, HUB] }),
});

export const DOT_STATE_ORDER = Object.freeze([
  "default",
  "think",
  "search",
  "write",
  "read",
  "code",
]);

export const DOT_HUB = HUB;
export const DOT_HIDDEN = HIDDEN;

export function isDotState(key) {
  return Object.prototype.hasOwnProperty.call(DOT_STATES, key);
}

export function periodOf(key) {
  return DOT_STATES[key]?.period || 1;
}

/** Evaluate a state at an arbitrary phase. Unknown states fall back to `default`. */
export function poseFor(key, phase) {
  const state = DOT_STATES[key] || DOT_STATES.default;
  const u = Number.isFinite(phase) ? phase - Math.floor(phase) : 0;
  return state.eval(u);
}

/**
 * Analytic velocity per dot in px/s, from a symmetric difference on the same
 * closed curve. Used to hand motion over to the next state without a jump.
 */
export function velocityFor(key, phase, sample = 0.0015) {
  const period = periodOf(key);
  const a = poseFor(key, phase - sample);
  const b = poseFor(key, phase + sample);
  const dt = 2 * sample * period;
  return a.map((p, i) => ({
    vx: (b[i].cx - p.cx) / dt,
    vy: (b[i].cy - p.cy) / dt,
    vr: (b[i].rx - p.rx) / dt,
  }));
}

export function mixPose(a, b, t) {
  const count = Math.max(a.length, b.length);
  const out = [];
  for (let dotIdx = 0; dotIdx < count; dotIdx++) {
    const left = a[dotIdx] || HIDDEN;
    const right = b[dotIdx] || HIDDEN;
    out.push({
      cx: lp(left.cx, right.cx, t),
      cy: lp(left.cy, right.cy, t),
      rx: lp(left.rx, right.rx, t),
      ry: lp(left.ry, right.ry, t),
    });
  }
  return out;
}

export function blendPoses(from, to, t, velocity = null, window = 0.052) {
  const k = clamp01(t);
  const eased = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
  const base = mixPose(from, to, eased);
  if (!velocity) return base;
  // Velocity is inherited as an *extra* displacement that is zero at both ends of
  // the blend: the switch itself never moves a dot (no positional jump), but the
  // dot leaves along its previous direction instead of pivoting on the spot.
  const decay = 4 * k * (1 - k) * window;
  return base.map((p, i) => {
    const v = velocity[i] || { vx: 0, vy: 0, vr: 0 };
    return {
      cx: p.cx + v.vx * decay,
      cy: p.cy + v.vy * decay,
      rx: Math.max(0, p.rx + v.vr * decay),
      ry: Math.max(0, p.ry + v.vr * decay),
    };
  });
}

export function advancePhase(key, phase, dt) {
  const period = periodOf(key);
  if (!Number.isFinite(dt) || dt <= 0) return phase - Math.floor(phase);
  return (phase + dt / period) % 1;
}

/**
 * Map a real host process activity to one of the six indicator states.
 * `data-process-activity` maps these host activities
 * (thinking, read, readImage, search, edit, write, commands, code, webSearch,
 * webFetch, subagents, plan, questions, tools, context). Nothing here looks at
 * reply text, and unknown values return null so the caller can keep the
 * conservative fallback instead of inventing a state.
 */
export const ACTIVITY_STATES = Object.freeze({
  thinking: "think",
  plan: "think",
  questions: "think",
  search: "search",
  webSearch: "search",
  read: "read",
  readImage: "read",
  webFetch: "read",
  context: "read",
  write: "write",
  edit: "write",
  code: "code",
  commands: "code",
  tools: "code",
});

export function mapProcessActivity(activity) {
  if (typeof activity !== "string" || !activity) return null;
  return ACTIVITY_STATES[activity] || null;
}