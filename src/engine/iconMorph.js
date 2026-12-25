// Geometric morph between the send arrow and the stop square.
//
// The two glyphs are closed polygons in a 24-unit box. Both are resampled to the
// same number of vertices along their perimeter and interpolated vertex by
// vertex, so the intermediate frames are real shapes — a polygon that is neither
// the arrow nor the square — rather than one glyph fading into the other.
//
// Everything here is pure: no DOM, no clock. The feature layer owns the timing.

const VERTICES = 96;

// Bent return arrow (`↵`): vertical stem on the right, rounded elbow, left-pointing arrowhead.
function quadCurve(points, p0, p1, p2, steps = 6) {
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    points.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
}

function sendReturnArrow() {
  const points = [
    [17.6, 4.4],
    [19.6, 4.4],
    [19.6, 10.2],
  ];
  quadCurve(points, [19.6, 10.2], [19.6, 15.4], [14.4, 15.4]);
  points.push(
    [8.0, 15.4],
    [11.2, 18.6],
    [9.8, 19.8],
    [4.4, 14.4],
    [9.8, 9.0],
    [11.2, 10.2],
    [8.0, 13.4],
    [14.4, 13.4],
  );
  quadCurve(points, [14.4, 13.4], [17.6, 13.4], [17.6, 10.2]);
  return points;
}

const SEND = Object.freeze(sendReturnArrow());

// Rounded square, sampled from a 2.4-radius corner so both polygons have
// comparable vertex density before resampling.
function stopSquare() {
  const left = 7;
  const top = 7;
  const size = 10;
  const radius = 2.4;
  const points = [];
  const corners = [
    [left + size - radius, top + radius, -Math.PI / 2],
    [left + size - radius, top + size - radius, 0],
    [left + radius, top + size - radius, Math.PI / 2],
    [left + radius, top + radius, Math.PI],
  ];
  const steps = 8;
  for (const [cx, cy, start] of corners) {
    for (let index = 0; index <= steps; index++) {
      const angle = start + (index / steps) * (Math.PI / 2);
      points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
    }
  }
  return points;
}

const STOP = Object.freeze(stopSquare());

function signedArea(points) {
  let sum = 0;
  for (let index = 0; index < points.length; index++) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

// Walk the outline at a constant arc-length step so both shapes end up with the
// same number of evenly spaced vertices. Normalizing winding direction prevents
// perimeter walks in opposite directions from pinching through the center.
export function resample(points, count = VERTICES) {
  const ordered = signedArea(points) < 0 ? points.slice().reverse() : points;
  let startIndex = 0;
  for (let i = 1; i < ordered.length; i++) {
    const p = ordered[i];
    const best = ordered[startIndex];
    if (p[1] < best[1] - 1e-9 || (Math.abs(p[1] - best[1]) < 1e-9 && p[0] < best[0])) startIndex = i;
  }
  const ring = ordered.slice(startIndex).concat(ordered.slice(0, startIndex));
  const length = ring.length;
  const lengths = [];
  let total = 0;
  for (let index = 0; index < length; index++) {
    const a = ring[index];
    const b = ring[(index + 1) % length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    lengths.push(len);
    total += len;
  }
  const step = total / count;
  const out = [];
  let segment = 0;
  let walked = 0;
  for (let index = 0; index < count; index++) {
    const target = index * step;
    while (segment < length - 1 && walked + lengths[segment] < target) {
      walked += lengths[segment];
      segment++;
    }
    const len = lengths[segment] || 1;
    const ratio = Math.max(0, Math.min(1, (target - walked) / len));
    const a = ring[segment];
    const b = ring[(segment + 1) % length];
    out.push([a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio]);
  }
  return out;
}

// Find the cyclic vertex offset on `target` that minimizes total squared
// vertex travel from `source` while keeping both rings in the same winding.
export function alignRings(source, target) {
  const n = Math.min(source.length, target.length);
  if (n <= 1) return target.slice();
  let bestOffset = 0;
  let bestCost = Infinity;
  for (let offset = 0; offset < n; offset++) {
    let cost = 0;
    for (let index = 0; index < n; index++) {
      const a = source[index];
      const b = target[(index + offset) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      cost += dx * dx + dy * dy;
    }
    if (cost < bestCost) {
      bestCost = cost;
      bestOffset = offset;
    }
  }
  if (bestOffset === 0) return target.slice();
  return target.slice(bestOffset).concat(target.slice(0, bestOffset));
}

export const SEND_SHAPE = Object.freeze(resample(SEND));
export const STOP_SHAPE = Object.freeze(alignRings(SEND_SHAPE, resample(STOP)));

export function morphPoints(from, to, t) {
  const k = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 1;
  if (k === 0) return from.map(([x, y]) => [x, y]);
  if (k === 1) return to.map(([x, y]) => [x, y]);
  const out = new Array(from.length);
  for (let index = 0; index < from.length; index++) {
    out[index] = [from[index][0] + (to[index][0] - from[index][0]) * k, from[index][1] + (to[index][1] - from[index][1]) * k];
  }
  return out;
}

// SVG path in the element's own pixel space: the glyph outline lives in a 24-unit
// box and the mask seat is 18 px, so everything is scaled on the way out.
export function pathFromPoints(points, scale = 18 / 24) {
  if (!points.length) return "";
  const round = (n) => Math.round(n * 100) / 100;
  let d = `M${round(points[0][0] * scale)} ${round(points[0][1] * scale)}`;
  for (let i = 1; i < points.length; i++) d += `L${round(points[i][0] * scale)} ${round(points[i][1] * scale)}`;
  return `${d}Z`;
}

export function shapeAt(t) {
  return pathFromPoints(morphPoints(SEND_SHAPE, STOP_SHAPE, t));
}

// Signed area, used by the tests to prove an intermediate frame is a genuinely
// different shape rather than a blend of colours.
export function polygonArea(points) {
  let sum = 0;
  for (let index = 0; index < points.length; index++) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum / 2);
}