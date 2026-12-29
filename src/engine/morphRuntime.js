// Real runtime Morphicons 2.0.2 icon animation engine for DSH Claude Suite.
// Drives sidebar interactive icons and the header theme toggle through closed-form
// polar decomposition (Procrustes rotation/scale/translation) and 240 Hz springs.
// MarkIcon (the sidebar collapse button) is never targeted or modified.

import {
  Spring,
  allocOutputs,
  buildPlan,
  cubicsToPathD,
  iconToCubics,
  interpPolar,
  resampleIcon,
  serialize,
} from "morphicons";
import { animate as motionAnimate } from "motion/mini";
import { spring as motionSpring } from "motion";
import { ICON_CATALOG, SPRING_PROFILES } from "./morphCatalog.js";

const DEFAULT_SAMPLES = 48;
const MAX_CACHE_SIZE = 256;
const SUBSTEP_SEC = 1 / 240;
const DEFAULT_MORPH_ROOTS = "nav.csb, .csb-menu, .csb-v2-recent, .csb-view-options";

const motionHandles = new WeakMap();

function stopMotionControl(element) {
  const active = motionHandles.get(element);
  if (!active) return;
  try {
    active.stop?.();
  } catch {}
  motionHandles.delete(element);
}

function runMotionSpring(element, keyframes, { visualDuration = 0.24, bounce = 0.26, scale = 1 } = {}) {
  if (!element || typeof element.animate !== "function") return null;
  stopMotionControl(element);
  const clampedScale = clampNumber(Number(scale) || 1, 0.25, 2.5);
  try {
    const control = motionAnimate(element, keyframes, {
      type: motionSpring,
      visualDuration: visualDuration * clampedScale,
      bounce,
    });
    motionHandles.set(element, control);
    return control;
  } catch {
    return null;
  }
}

const sampledCache = new Map();
const canonicalCache = new Map();
const planCache = new Map();

function clampNumber(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

function cacheSet(map, key, value) {
  if (map.size >= MAX_CACHE_SIZE) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, value);
  return value;
}

export function getCanonicalPath(rawPath) {
  if (!rawPath) return "";
  const hit = canonicalCache.get(rawPath);
  if (hit !== undefined) return hit;
  try {
    const canon = cubicsToPathD(iconToCubics(rawPath));
    return cacheSet(canonicalCache, rawPath, canon);
  } catch {
    return rawPath;
  }
}

function getSampledIcon(rawPath, count = DEFAULT_SAMPLES) {
  const key = `${count}:${rawPath}`;
  const hit = sampledCache.get(key);
  if (hit) return hit;
  return cacheSet(sampledCache, key, resampleIcon(rawPath, count));
}

export function getMorphPlan(fromPath, toPath, count = DEFAULT_SAMPLES) {
  const key = `${count}:${fromPath}\0${toPath}`;
  const hit = planCache.get(key);
  if (hit) return hit;
  const plan = buildPlan(
    getSampledIcon(fromPath, count),
    getSampledIcon(toPath, count),
  );
  return cacheSet(planCache, key, plan);
}

function applyPivotTransform(buffers, pivotX, pivotY, angleDeg, shiftX, shiftY) {
  if (angleDeg === 0 && shiftX === 0 && shiftY === 0) return;
  const radians = (angleDeg * Math.PI) / 180;
  const cosVal = Math.cos(radians);
  const sinVal = Math.sin(radians);
  for (let subIndex = 0; subIndex < buffers.length; subIndex++) {
    const pts = buffers[subIndex];
    for (let offset = 0; offset < pts.length; offset += 2) {
      const relX = pts[offset] - pivotX;
      const relY = pts[offset + 1] - pivotY;
      pts[offset] = pivotX + shiftX + relX * cosVal - relY * sinVal;
      pts[offset + 1] = pivotY + shiftY + relX * sinVal + relY * cosVal;
    }
  }
}

function copySampledToBuffers(sampledSubs, outBuffers) {
  for (let subIndex = 0; subIndex < sampledSubs.length; subIndex++) {
    outBuffers[subIndex].set(sampledSubs[subIndex].pts);
  }
}

function snapshotOutputs(outputs, closedFlags) {
  return outputs.map((buf, index) => ({
    pts: Float64Array.from(buf),
    closed: closedFlags[index],
  }));
}

// Continuous 240 Hz critically/under-damped spring channel for exact pivot/hinge/theme tracking.
function createScalarSpring(initial = 0) {
  return {
    value: initial,
    velocity: 0,
    goal: initial,
    stiffness: 240,
    damping: 24,
    configure(profile) {
      this.stiffness = profile?.stiffness ?? 240;
      this.damping = profile?.damping ?? 24;
    },
    step(dtSec, tolerance = 0.001, velTolerance = 0.02) {
      const steps = Math.max(1, Math.min(16, Math.ceil(dtSec / SUBSTEP_SEC)));
      const slice = dtSec / steps;
      for (let idx = 0; idx < steps; idx++) {
        const accel = this.stiffness * (this.goal - this.value) - this.damping * this.velocity;
        this.velocity += accel * slice;
        this.value += this.velocity * slice;
      }
      if (
        Math.abs(this.goal - this.value) < tolerance &&
        Math.abs(this.velocity) < velTolerance
      ) {
        this.value = this.goal;
        this.velocity = 0;
        return true;
      }
      return false;
    },
    snap(nextGoal) {
      this.value = nextGoal;
      this.goal = nextGoal;
      this.velocity = 0;
    },
  };
}

function createMorphLayerController(pathEl, spec, sampleCount, initialState) {
  const spring = new Spring();
  let currentState = initialState;
  let currentD = resolveTerminalPath(spec, initialState);
  let fromD = currentD;
  let targetD = currentD;
  let plan = null;
  let outputs = null;
  let closedFlags = null;
  let flying = false;
  let drawn = false;
  let stageQueue = [];
  let advanceThreshold = 1;
  let lastDrawnD = null;

  function writePathD(nextPathD) {
    if (nextPathD === lastDrawnD) return;
    lastDrawnD = nextPathD;
    pathEl.setAttribute("d", nextPathD);
  }

  function resolveTerminalPath(layerSpec, stateName) {
    const entry = layerSpec.states[stateName] ?? layerSpec.states.rest;
    if (Array.isArray(entry)) return entry[entry.length - 1].d;
    return entry;
  }

  function resolveRestMarkup(stateName, fallbackPath) {
    if (spec.emptyAtRest && stateName === "rest") return "";
    const explicit = spec.canonical?.[stateName];
    return getCanonicalPath(explicit || fallbackPath);
  }

  function paintRest(stateName, rawPath) {
    currentState = stateName;
    currentD = rawPath;
    fromD = rawPath;
    targetD = rawPath;
    plan = null;
    outputs = null;
    closedFlags = null;
    flying = false;
    drawn = false;
    stageQueue = [];
    spring.x = 1;
    spring.v = 0;
    writePathD(resolveRestMarkup(stateName, rawPath));
  }

  function launchStage(stage, reverseHint) {
    const nextPath = stage.d;
    const profile = stage.spring || SPRING_PROFILES.hoverEnter;
    const prevSpeed = spring.v;
    if (flying && plan && outputs && closedFlags) {
      if (!drawn) interpPolar(plan, clampNumber(spring.x, -0.06, 1.06), outputs);
      plan = buildPlan(
        snapshotOutputs(outputs, closedFlags),
        getSampledIcon(nextPath, sampleCount),
      );
    } else {
      plan = getMorphPlan(currentD, nextPath, sampleCount);
    }
    outputs = allocOutputs(plan);
    closedFlags = plan.items.map((item) => item.closed);
    fromD = currentD;
    targetD = nextPath;
    advanceThreshold = stage.advanceAt ?? 1;
    spring.config(profile.stiffness, profile.damping);
    spring.x = 0;
    if (flying) {
      spring.v = reverseHint
        ? clampNumber(-prevSpeed * 0.3, -3.5, 3.5)
        : clampNumber(prevSpeed * 0.45, -5, 5);
    } else {
      spring.v = 0;
    }
    flying = true;
    drawn = false;
  }

  // Paint canonical initial state immediately upon attachment.
  paintRest(initialState, currentD);

  return {
    get active() {
      return flying;
    },
    transitionTo(nextState, instant) {
      const entry = spec.states[nextState] ?? spec.states.rest;
      const isExit = nextState === "rest";
      const defaultSpring = isExit
        ? spec.springs?.exit || SPRING_PROFILES.hoverExit
        : spec.springs?.enter || SPRING_PROFILES.hoverEnter;
      const stages = Array.isArray(entry)
        ? entry.map((stage) => ({
            d: stage.d,
            spring: stage.spring || defaultSpring,
            advanceAt: stage.advanceAt ?? 1,
          }))
        : [{ d: entry, spring: defaultSpring, advanceAt: 1 }];
      const terminalD = stages[stages.length - 1].d;
      if (instant) {
        paintRest(nextState, terminalD);
        return false;
      }
      if (!flying && currentState === nextState && currentD === terminalD) {
        return false;
      }
      const reverseHint = flying && terminalD === fromD;
      currentState = nextState;
      stageQueue = stages.slice(1);
      launchStage(stages[0], reverseHint);
      return true;
    },
    tick(dtSec) {
      if (!flying || !plan || !outputs || !closedFlags) return false;
      const settled =
        spring.step(dtSec) ||
        (Math.abs(1 - spring.x) < 0.003 && Math.abs(spring.v) < 0.05);
      const tVal = clampNumber(spring.x, -0.06, 1.06);
      interpPolar(plan, tVal, outputs);
      drawn = true;
      writePathD(serialize(outputs, closedFlags));
      if (stageQueue.length > 0 && (settled || spring.x >= advanceThreshold)) {
        const nextStage = stageQueue.shift();
        currentD = targetD;
        launchStage(nextStage, false);
        return true;
      }
      if (settled) {
        paintRest(currentState, targetD);
        return false;
      }
      return true;
    },
    snapToState(stateName) {
      paintRest(stateName, resolveTerminalPath(spec, stateName));
    },
  };
}

function createPivotLayerController(pathEl, spec, sampleCount, initialState) {
  const pivotCfg = spec.pivot;
  const initPose = pivotCfg.states[initialState] || pivotCfg.states.rest;
  const degSpring = createScalarSpring(initPose.deg);
  const shiftXSpring = createScalarSpring(initPose.dx);
  const shiftYSpring = createScalarSpring(initPose.dy);
  const shapeSpring = createScalarSpring(1);

  let currentState = initialState;
  let currentD = spec.states[initialState] ?? spec.states.rest;
  let targetD = currentD;
  let plan = null;
  let outputs = null;
  let closedFlags = null;
  let staticSampled = null;
  let transformedBuffers = null;
  let lastDrawnD = null;
  let flying = false;
  let drawn = false;

  function writePathD(nextPathD) {
    if (nextPathD === lastDrawnD) return;
    lastDrawnD = nextPathD;
    pathEl.setAttribute("d", nextPathD);
  }

  function ensureTransformedBuffers(sourceBuffers) {
    if (
      !transformedBuffers ||
      transformedBuffers.length !== sourceBuffers.length ||
      transformedBuffers.some((buf, idx) => buf.length !== sourceBuffers[idx].length)
    ) {
      transformedBuffers = sourceBuffers.map((buf) => new Float64Array(buf.length));
    }
    for (let idx = 0; idx < sourceBuffers.length; idx++) {
      transformedBuffers[idx].set(sourceBuffers[idx]);
    }
    return transformedBuffers;
  }

  function renderCurrent() {
    let buffers;
    let flags;
    if (plan && outputs && closedFlags) {
      const tVal = clampNumber(shapeSpring.value, -0.06, 1.06);
      interpPolar(plan, tVal, outputs);
      drawn = true;
      buffers = outputs;
      flags = closedFlags;
    } else {
      if (!staticSampled) staticSampled = getSampledIcon(targetD, sampleCount);
      if (!outputs || outputs.length !== staticSampled.length) {
        outputs = staticSampled.map((sub) => new Float64Array(sub.pts.length));
        closedFlags = staticSampled.map((sub) => sub.closed);
      }
      copySampledToBuffers(staticSampled, outputs);
      buffers = outputs;
      flags = closedFlags;
    }
    const transformed = ensureTransformedBuffers(buffers);
    applyPivotTransform(
      transformed,
      pivotCfg.cx,
      pivotCfg.cy,
      degSpring.value,
      shiftXSpring.value,
      shiftYSpring.value,
    );
    writePathD(serialize(transformed, flags));
  }

  function paintRest(stateName) {
    currentState = stateName;
    const pose = pivotCfg.states[stateName] || pivotCfg.states.rest;
    const rawPath = spec.states[stateName] ?? spec.states.rest;
    currentD = rawPath;
    targetD = rawPath;
    degSpring.snap(pose.deg);
    shiftXSpring.snap(pose.dx);
    shiftYSpring.snap(pose.dy);
    shapeSpring.snap(1);
    plan = null;
    staticSampled = null;
    flying = false;
    drawn = false;
    if (pose.deg === 0 && pose.dx === 0 && pose.dy === 0) {
      writePathD(getCanonicalPath(rawPath));
    } else {
      renderCurrent();
    }
  }

  paintRest(initialState);

  return {
    get active() {
      return flying;
    },
    transitionTo(nextState, instant) {
      if (instant) {
        paintRest(nextState);
        return false;
      }
      const pose = pivotCfg.states[nextState] || pivotCfg.states.rest;
      const nextD = spec.states[nextState] ?? spec.states.rest;
      const isExit = nextState === "rest";
      const profile = isExit
        ? spec.springs?.exit || SPRING_PROFILES.hoverExit
        : spec.springs?.enter || SPRING_PROFILES.hoverEnter;

      if (
        !flying &&
        currentState === nextState &&
        degSpring.value === pose.deg &&
        shiftXSpring.value === pose.dx &&
        shiftYSpring.value === pose.dy &&
        currentD === nextD
      ) {
        return false;
      }

      if (nextD !== targetD || (plan && shapeSpring.value < 1)) {
        if (plan && outputs && closedFlags) {
          if (!drawn) interpPolar(plan, clampNumber(shapeSpring.value, -0.06, 1.06), outputs);
          plan = buildPlan(
            snapshotOutputs(outputs, closedFlags),
            getSampledIcon(nextD, sampleCount),
          );
        } else {
          plan = getMorphPlan(currentD, nextD, sampleCount);
        }
        outputs = allocOutputs(plan);
        closedFlags = plan.items.map((item) => item.closed);
        staticSampled = null;
        shapeSpring.value = 0;
        shapeSpring.velocity = 0;
        shapeSpring.goal = 1;
        shapeSpring.configure(profile);
        drawn = false;
      } else {
        plan = null;
        staticSampled = getSampledIcon(nextD, sampleCount);
      }

      currentState = nextState;
      targetD = nextD;
      degSpring.goal = pose.deg;
      shiftXSpring.goal = pose.dx;
      shiftYSpring.goal = pose.dy;
      degSpring.configure(profile);
      shiftXSpring.configure(profile);
      shiftYSpring.configure(profile);
      flying = true;
      return true;
    },
    tick(dtSec) {
      if (!flying) return false;
      const degDone = degSpring.step(dtSec, 0.15, 1.2);
      const dxDone = shiftXSpring.step(dtSec, 0.004, 0.06);
      const dyDone = shiftYSpring.step(dtSec, 0.004, 0.06);
      const shapeDone = plan ? shapeSpring.step(dtSec, 0.003, 0.05) : true;
      if (degDone && dxDone && dyDone && shapeDone) {
        paintRest(currentState);
        return false;
      }
      renderCurrent();
      return true;
    },
    snapToState(stateName) {
      paintRest(stateName);
    },
  };
}

// Parse a ray SVG path into [innerX, innerY, outerX, outerY] ordered from orb center outward.
function parseRaySegment(rayPath, centerX, centerY) {
  try {
    const cubics = iconToCubics(rayPath);
    if (!cubics.length) return null;
    const pts = cubics[0].pts;
    if (pts.length < 4) return null;
    const startX = pts[0];
    const startY = pts[1];
    const endX = pts[pts.length - 2];
    const endY = pts[pts.length - 1];
    const distStart = Math.hypot(startX - centerX, startY - centerY);
    const distEnd = Math.hypot(endX - centerX, endY - centerY);
    return distStart <= distEnd
      ? { innerX: startX, innerY: startY, outerX: endX, outerY: endY, raw: rayPath }
      : { innerX: endX, innerY: endY, outerX: startX, outerY: startY, raw: rayPath };
  } catch {
    return null;
  }
}

function parseViewBoxCenter(viewBox) {
  const parts = String(viewBox || "0 0 16 16")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length === 4 && parts.every(Number.isFinite)) {
    return [parts[0] + parts[2] / 2, parts[1] + parts[3] / 2];
  }
  return [8, 8];
}

function formatRayPath(x1, y1, x2, y2) {
  return `M${Number(x1.toFixed(2))} ${Number(y1.toFixed(2))}L${Number(x2.toFixed(2))} ${Number(y2.toFixed(2))}`;
}

/**
 * Create a Morphicons-driven theme toggle animator (sun <-> moon polar morph +
 * radial geometric ray retraction & bloom with staggered sunbeams).
 */
export function createThemeMorphController({
  env,
  motionScale = () => 1,
  isReduced = () => false,
  scheduleFrame,
  cancelFrame,
} = {}) {
  const instances = new WeakMap();
  const activeSet = new Set();
  let frameToken = null;
  let lastStamp = -1;

  const requestTick =
    typeof scheduleFrame === "function"
      ? scheduleFrame
      : (cb) => {
          const frameId = env?.requestAnimationFrame?.(cb);
          return frameId ? () => env?.cancelAnimationFrame?.(frameId) : null;
        };

  function nowMs() {
    const perfNow = env?.performance?.now?.();
    return Number.isFinite(perfNow) ? perfNow : Date.now();
  }

  function ensureRunning() {
    if (frameToken || activeSet.size === 0) return;
    lastStamp = -1;
    const loop = () => {
      frameToken = null;
      const stamp = nowMs();
      // Cap frame delta tightly at 1/60s so ViewTransition snapshot capture stalls
      // never teleport the morph forward by 20-30% in a single frame.
      const rawDt = lastStamp < 0 ? 1 / 90 : clampNumber((stamp - lastStamp) / 1000, 0.001, 1 / 60);
      lastStamp = stamp;
      const scale = Math.max(0.25, Math.min(2.5, Number(motionScale()) || 1));
      const dtSec = rawDt / scale;
      for (const item of [...activeSet]) {
        if (!item.svg.isConnected || !item.tick(dtSec)) {
          activeSet.delete(item);
        }
      }
      if (activeSet.size > 0) {
        frameToken = requestTick(loop);
      } else {
        lastStamp = -1;
      }
    };
    frameToken = requestTick(loop);
  }

  function buildThemeRecord(svg, sunPath, moonPath, rays, viewBox) {
    const bodyEl = svg.querySelector?.(".csb-theme-body");
    const sunGroupEl = svg.querySelector?.(".csb-theme-sun");
    const rayEls = Array.from(svg.querySelectorAll?.(".csb-theme-rays path") || []);
    const [centerX, centerY] = parseViewBoxCenter(viewBox);
    const plan = getMorphPlan(sunPath, moonPath, DEFAULT_SAMPLES);
    const outputs = allocOutputs(plan);
    const closedFlags = plan.items.map((item) => item.closed);
    const parsedRays = rays.map((raw, index) => {
      const seg = parseRaySegment(raw, centerX, centerY);
      if (!seg) return null;
      // Cardinal rays lead slightly; diagonal rays trail by 0.10 for organic bloom/tuck.
      const angle = Math.atan2(seg.outerY - centerY, seg.outerX - centerX);
      const diagonalWeight = Math.abs(Math.sin(2 * angle));
      return {
        ...seg,
        stagger: diagonalWeight * 0.1,
        element: rayEls[index] || null,
        lastD: null,
        lastOpacity: null,
      };
    });
    const initialPhase = Number(bodyEl?.getAttribute?.("data-cs-shape-t") || 0);
    const spring = createScalarSpring(clampNumber(initialPhase, 0, 1));
    spring.configure(SPRING_PROFILES.theme);
    let lastBodyD = null;
    let lastPhaseStr = null;
    let lastGroupTransform = null;
    let warmupFrames = 0;

    function applyPhase(phaseValue, exactEndpoint) {
      const clamped = clampNumber(phaseValue, 0, 1);
      const phaseStr = String(exactEndpoint ?? Number(clamped.toFixed(4)));
      if (bodyEl) {
        let bodyD;
        if (exactEndpoint === 0) bodyD = sunPath;
        else if (exactEndpoint === 1) bodyD = moonPath;
        else {
          interpPolar(plan, clamped, outputs);
          bodyD = serialize(outputs, closedFlags);
        }
        if (bodyD !== lastBodyD) {
          lastBodyD = bodyD;
          bodyEl.setAttribute("d", bodyD);
        }
        if (phaseStr !== lastPhaseStr) {
          bodyEl.setAttribute("data-cs-shape-t", phaseStr);
        }
      }
      if (phaseStr !== lastPhaseStr) {
        lastPhaseStr = phaseStr;
        svg.style?.setProperty?.("--cs-theme-phase", phaseStr);
      }
      // Subtle ripple-linked celestial breath & twist on the whole glyph group:
      // returns cleanly to identity at both resting endpoints (0 and 1) so the
      // settled icon never clips or jumps when ViewTransition finishes.
      if (sunGroupEl) {
        let nextTransform = "";
        if (exactEndpoint === null) {
          const arc = Math.sin(Math.PI * clamped);
          const breathScale = 1 + 0.055 * arc;
          const twistDeg = -18 * arc;
          nextTransform = `translate(${centerX} ${centerY}) rotate(${twistDeg.toFixed(2)}) scale(${breathScale.toFixed(4)}) translate(${-centerX} ${-centerY})`;
        }
        if (nextTransform !== lastGroupTransform) {
          lastGroupTransform = nextTransform;
          if (nextTransform) sunGroupEl.setAttribute("transform", nextTransform);
          else sunGroupEl.removeAttribute?.("transform");
        }
      }

      // Geometrically retract each sun ray radially inward along its own axis as sun -> moon,
      // and bloom rays smoothly outward from the orb rim as moon -> sun across [0.00..0.72].
      const swirlRad = ((24 * clamped) * Math.PI) / 180;
      const cosSwirl = Math.cos(swirlRad);
      const sinSwirl = Math.sin(swirlRad);
      for (let idx = 0; idx < parsedRays.length; idx++) {
        const ray = parsedRays[idx];
        const rayEl = ray?.element || rayEls[idx];
        if (!ray || !rayEl) continue;
        if (exactEndpoint === 0) {
          if (ray.lastD !== ray.raw) {
            ray.lastD = ray.raw;
            rayEl.setAttribute("d", ray.raw);
          }
          if (ray.lastOpacity !== "") {
            ray.lastOpacity = "";
            rayEl.style?.removeProperty?.("opacity");
          }
          continue;
        }
        const localProgress = clampNumber((clamped - ray.stagger) / 0.62, 0, 1);
        if (localProgress >= 0.98 || exactEndpoint === 1) {
          if (ray.lastOpacity !== "0") {
            ray.lastOpacity = "0";
            rayEl.style?.setProperty?.("opacity", "0");
          }
          continue;
        }
        const eased = localProgress * localProgress * (3 - 2 * localProgress);
        // Pull inner root inward right into the orb rim while contracting outer tip cleanly into root.
        const rootScale = 1 - 0.36 * eased;
        const rootX = centerX + (ray.innerX - centerX) * rootScale;
        const rootY = centerY + (ray.innerY - centerY) * rootScale;
        const tipX = rootX + (ray.outerX - ray.innerX) * (1 - eased);
        const tipY = rootY + (ray.outerY - ray.innerY) * (1 - eased);

        const rotX1 = centerX + (rootX - centerX) * cosSwirl - (rootY - centerY) * sinSwirl;
        const rotY1 = centerY + (rootX - centerX) * sinSwirl + (rootY - centerY) * cosSwirl;
        const rotX2 = centerX + (tipX - centerX) * cosSwirl - (tipY - centerY) * sinSwirl;
        const rotY2 = centerY + (tipX - centerX) * sinSwirl + (tipY - centerY) * cosSwirl;
        const nextRayD = formatRayPath(rotX1, rotY1, rotX2, rotY2);
        if (nextRayD !== ray.lastD) {
          ray.lastD = nextRayD;
          rayEl.setAttribute("d", nextRayD);
        }
        let nextOpacity = "1";
        if (localProgress > 0.62) {
          const fadeT = clampNumber((localProgress - 0.62) / 0.36, 0, 1);
          const fadeSmooth = 1 - fadeT * fadeT * (3 - 2 * fadeT);
          nextOpacity = String(Number(fadeSmooth.toFixed(3)));
        }
        if (nextOpacity !== ray.lastOpacity) {
          ray.lastOpacity = nextOpacity;
          rayEl.style?.setProperty?.("opacity", nextOpacity);
        }
      }
    }

    const record = {
      svg,
      sunPath,
      moonPath,
      spring,
      applyPhase,
      morphTo(targetPhase, reduced) {
        const goal = targetPhase ? 1 : 0;
        if (reduced || isReduced()) {
          spring.snap(goal);
          applyPhase(goal, goal);
          activeSet.delete(record);
          return;
        }
        const wasIdle = !activeSet.has(record);
        spring.goal = goal;
        spring.configure(SPRING_PROFILES.theme);
        if (Math.abs(spring.goal - spring.value) < 0.001 && Math.abs(spring.velocity) < 0.02) {
          spring.snap(goal);
          applyPhase(goal, goal);
          return;
        }
        if (wasIdle) warmupFrames = 0;
        activeSet.add(record);
        ensureRunning();
      },
      tick(dtSec) {
        // Guard the first three frames after starting from rest against ViewTransition capture spikes.
        const pacedDt = warmupFrames < 3 ? Math.min(dtSec, 1 / 90) : dtSec;
        warmupFrames++;
        const done = spring.step(pacedDt, 0.0012, 0.02);
        if (done) {
          applyPhase(spring.goal, spring.goal);
          return false;
        }
        applyPhase(spring.value, null);
        return true;
      },
      syncToCurrent() {
        applyPhase(spring.value, Math.abs(spring.value - spring.goal) < 0.001 ? spring.goal : null);
      },
    };
    return record;
  }

  function ensureThemeRecord(svg, { sunPath, moonPath, rays, viewBox }) {
    let record = instances.get(svg);
    if (!record || record.sunPath !== sunPath || record.moonPath !== moonPath) {
      record = buildThemeRecord(svg, sunPath, moonPath, rays, viewBox);
      instances.set(svg, record);
      record.syncToCurrent();
      svg.setAttribute?.("data-cs-morph-theme-live", "1");
    }
    return record;
  }

  return {
    prewarmSvg(svg, options) {
      if (!svg || !options?.sunPath || !options?.moonPath) return false;
      ensureThemeRecord(svg, options);
      return true;
    },
    morphSvg(svg, { targetPhase, sunPath, moonPath, rays, viewBox, reduced = false }) {
      if (!svg) return false;
      const record = ensureThemeRecord(svg, { sunPath, moonPath, rays, viewBox });
      record.morphTo(targetPhase, reduced);
      return true;
    },
    isRunning(svg) {
      const record = instances.get(svg);
      return Boolean(record && activeSet.has(record));
    },
    dispose() {
      activeSet.clear();
      if (frameToken) {
        frameToken();
        frameToken = null;
      }
      if (typeof cancelFrame === "function") cancelFrame();
    },
  };
}

/**
 * Main sidebar & theme Morphicons runtime installer.
 * Attaches cleanly to `nav.csb` buttons via delegated pointer/focus listeners and
 * attribute observation, while explicitly skipping MarkIcon (.csb-mark-svg).
 */
export function installIconMorph({
  env,
  cse = null,
  studio = null,
  media = null,
  cssCompute = null,
  rootSelector = DEFAULT_MORPH_ROOTS,
} = {}) {
  const doc = env?.document;
  if (!doc) return () => {};

  const controllers = new WeakMap();
  const trackedSvgs = new Set();
  const activeSvgs = new Set();
  const hoveredButtons = new WeakSet();
  const focusedButtons = new WeakSet();
  const pressedButtons = new Set();
  let disposed = false;
  let frameCancel = null;
  let lastTimestamp = -1;

  function readMotionScale() {
    if (typeof cssCompute?.motionScale === "function") return cssCompute.motionScale();
    try {
      if (media?.matches?.("(prefers-reduced-motion: reduce)")) return 0;
      const getStyle = env?.getComputedStyle || globalThis.getComputedStyle;
      const raw = getStyle?.(doc.documentElement)?.getPropertyValue?.("--motion")?.trim();
      const parsed = raw ? Number(raw) : 1;
      return Number.isFinite(parsed) ? clampNumber(parsed, 0, 2) : 1;
    } catch {
      return 1;
    }
  }

  function motionAllowedFor(kind) {
    const rootEl = doc.documentElement;
    if (!rootEl || doc.visibilityState === "hidden") return false;
    if (rootEl.getAttribute?.("data-cs-motion") === "off") return false;
    if (rootEl.hasAttribute?.("data-cs-paused")) return false;
    const policy = rootEl.getAttribute?.("data-claude-cse-motion-policy") || "";
    if (policy === "quiet" || policy === "off") return false;
    const disabledList = (rootEl.getAttribute?.("data-cs-disabled") || "").split(/\s+/);
    const channel = kind === "state" ? "sidebar" : "feedback";
    if (disabledList.includes(channel)) return false;
    if (studio?.blocked?.(channel)) return false;
    if (cse?.motion?.allowDecoration?.() === false) return false;
    if (media?.matches?.("(prefers-reduced-motion: reduce)")) return false;
    if (media?.matches?.("(forced-colors: active)")) return false;
    try {
      if (env?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return false;
      if (env?.matchMedia?.("(forced-colors: active)")?.matches) return false;
    } catch {}
    return readMotionScale() > 0;
  }

  function nowMs() {
    const perfNow = env?.performance?.now?.();
    return Number.isFinite(perfNow) ? perfNow : Date.now();
  }

  function scheduleTick(callback) {
    const clock = cse?.frames?.icons ?? env;
    if (typeof clock?.requestAnimationFrame === "function") {
      const frameId = clock.requestAnimationFrame(callback);
      return frameId ? () => clock.cancelAnimationFrame?.(frameId) : null;
    }
    return null;
  }

  function ensureTicker() {
    if (disposed || frameCancel || activeSvgs.size === 0) return;
    lastTimestamp = -1;
    const step = () => {
      frameCancel = null;
      if (disposed) return;
      const stamp = nowMs();
      const rawDt = lastTimestamp < 0 ? 1 / 60 : clampNumber((stamp - lastTimestamp) / 1000, 0.001, 1 / 60);
      lastTimestamp = stamp;
      const scale = Math.max(0.25, Math.min(2.5, readMotionScale() || 1));
      const dtSec = rawDt / scale;
      for (const record of [...activeSvgs]) {
        if (!record.svg.isConnected) {
          activeSvgs.delete(record);
          trackedSvgs.delete(record.svg);
          continue;
        }
        let stillRunning = false;
        for (let idx = 0; idx < record.layers.length; idx++) {
          if (record.layers[idx].tick(dtSec)) stillRunning = true;
        }
        if (!stillRunning) activeSvgs.delete(record);
      }
      if (activeSvgs.size > 0) {
        frameCancel = scheduleTick(step);
      } else {
        lastTimestamp = -1;
      }
    };
    frameCancel = scheduleTick(step);
  }

  function computeState(svg, spec) {
    const button = svg.closest?.("button");
    const isEnabled = !button || !button.disabled;
    const isInteractive = isEnabled && Boolean(button && (hoveredButtons.has(button) || focusedButtons.has(button)));
    if (spec.kind === "density") {
      const modeAttr = svg.getAttribute?.("data-density");
      const mode = modeAttr === "compact" || modeAttr === "comfortable" ? modeAttr : "normal";
      return isInteractive ? `${mode}Hover` : mode;
    }
    if (spec.kind === "toggle") {
      const isPressed =
        button?.getAttribute?.("aria-pressed") === "true" ||
        button?.classList?.contains?.("is-on");
      if (isPressed) return isInteractive ? "activeHover" : "active";
      return isInteractive ? "hover" : "rest";
    }
    if (spec.kind === "state") {
      const isOpen = svg.getAttribute?.("data-open") === "yes";
      if (isOpen) return isInteractive && spec.layers.some((layer) => layer.states.activeHover) ? "activeHover" : "active";
      return isInteractive ? "hover" : "rest";
    }
    if (spec.kind === "expand") {
      const isExpanded =
        button?.getAttribute?.("aria-expanded") === "true" ||
        button?.getAttribute?.("aria-pressed") === "true";
      if (isExpanded) return isInteractive ? "activeHover" : "active";
      return isInteractive ? "hover" : "rest";
    }
    return isInteractive ? "hover" : "rest";
  }

  function attachSvg(svg) {
    if (!svg || svg.classList?.contains?.("csb-mark-svg")) return null;
    const existing = controllers.get(svg);
    if (existing) return existing;
    const morphId = svg.getAttribute?.("data-csb-morph");
    const spec = morphId ? ICON_CATALOG[morphId] : null;
    if (!spec) return null;

    const pathNodes = Array.from(svg.querySelectorAll?.("path[data-csb-morph-layer]") || []);
    if (pathNodes.length !== spec.layers.length) return null;

    const initialState = computeState(svg, spec);
    const sampleCount = spec.samples || DEFAULT_SAMPLES;
    const layers = spec.layers.map((layerSpec, idx) =>
      layerSpec.mode === "pivot"
        ? createPivotLayerController(pathNodes[idx], layerSpec, sampleCount, initialState)
        : createMorphLayerController(pathNodes[idx], layerSpec, sampleCount, initialState),
    );
    const record = {
      svg,
      morphId,
      spec,
      layers,
      lastState: initialState,
    };
    controllers.set(svg, record);
    trackedSvgs.add(svg);
    svg.setAttribute?.("data-csb-morph-live", "1");
    return record;
  }

  function syncSvg(svg, forceInstant = false) {
    const record = attachSvg(svg);
    if (!record) return;
    const prevState = record.lastState;
    const nextState = computeState(svg, record.spec);
    if (nextState === prevState && !forceInstant) return;
    record.lastState = nextState;
    const instant = forceInstant || !motionAllowedFor(record.spec.kind);
    let started = false;
    for (let idx = 0; idx < record.layers.length; idx++) {
      if (record.layers[idx].transitionTo(nextState, instant)) started = true;
    }
    if (started && !instant) {
      activeSvgs.add(record);
      ensureTicker();
      const motionRate = readMotionScale() || 1;
      const enteringHover = nextState === "hover" || nextState.endsWith("Hover");
      const leavingHover = !enteringHover && (prevState === "hover" || prevState.endsWith("Hover"));
      if (enteringHover) {
        runMotionSpring(svg, { scale: 1.07 }, { visualDuration: 0.22, bounce: 0.28, scale: motionRate });
      } else if (leavingHover) {
        runMotionSpring(svg, { scale: 1 }, { visualDuration: 0.24, bounce: 0.16, scale: motionRate });
      } else if (record.spec.kind !== "hover") {
        runMotionSpring(svg, { scale: [0.92, 1.08, 1] }, { visualDuration: 0.28, bounce: 0.34, scale: motionRate });
      }
    } else if (instant) {
      activeSvgs.delete(record);
      stopMotionControl(svg);
    }
  }

  function syncSubtree(container, forceInstant = false) {
    if (!container) return;
    if (container.matches?.("svg[data-csb-morph]")) {
      syncSvg(container, forceInstant);
    }
    const svgs = container.querySelectorAll?.("svg[data-csb-morph]");
    if (!svgs) return;
    for (const svg of svgs) syncSvg(svg, forceInstant);
  }

  function syncButton(button) {
    if (!button || !button.closest?.(rootSelector)) return;
    syncSubtree(button, false);
  }

  function matchScopedButton(target) {
    const button = target?.closest?.("button");
    if (!button || !button.closest?.(rootSelector)) return null;
    return button;
  }

  function onPointerOver(event) {
    if (event.pointerType === "touch") return;
    const button = matchScopedButton(event.target);
    if (!button || hoveredButtons.has(button)) return;
    hoveredButtons.add(button);
    syncButton(button);
  }

  function onPointerOut(event) {
    const button = matchScopedButton(event.target);
    if (!button || !hoveredButtons.has(button)) return;
    if (event.relatedTarget && button.contains?.(event.relatedTarget)) return;
    hoveredButtons.delete(button);
    syncButton(button);
  }

  function releasePressed(event, cancelled = false) {
    if (pressedButtons.size === 0) return;
    const targetButton = cancelled ? null : matchScopedButton(event?.target);
    const motionRate = readMotionScale() || 1;
    const allowFeedback = motionAllowedFor("feedback");
    for (const button of [...pressedButtons]) {
      pressedButtons.delete(button);
      const isDirectRelease = !cancelled && button === targetButton && !button.disabled;
      const restScale = !button.disabled && hoveredButtons.has(button) ? 1.07 : 1;
      for (const svg of button.querySelectorAll?.("svg[data-csb-morph]") || []) {
        if (svg.classList?.contains?.("csb-mark-svg")) continue;
        if (!allowFeedback || !svg.isConnected) {
          stopMotionControl(svg);
          continue;
        }
        const morphId = svg.getAttribute?.("data-csb-morph");
        if (isDirectRelease && morphId === "trash-2") {
          runMotionSpring(
            svg,
            { scale: [0.88, 1.08, restScale], rotate: [0, -7, 5, 0] },
            { visualDuration: 0.32, bounce: 0.3, scale: motionRate },
          );
        } else if (isDirectRelease) {
          runMotionSpring(
            svg,
            { scale: [0.88, 1.11, restScale] },
            { visualDuration: 0.26, bounce: 0.36, scale: motionRate },
          );
        } else {
          runMotionSpring(
            svg,
            { scale: restScale },
            { visualDuration: 0.18, bounce: 0.14, scale: motionRate },
          );
        }
      }
    }
  }

  function onPointerDown(event) {
    if (event.button > 0) return;
    const button = matchScopedButton(event.target);
    if (!button || button.disabled || !motionAllowedFor("feedback")) return;
    const motionRate = readMotionScale() || 1;
    pressedButtons.add(button);
    for (const svg of button.querySelectorAll?.("svg[data-csb-morph]") || []) {
      if (svg.classList?.contains?.("csb-mark-svg")) continue;
      runMotionSpring(svg, { scale: 0.88 }, { visualDuration: 0.12, bounce: 0.1, scale: motionRate });
    }
  }

  function onPointerUp(event) {
    if (pressedButtons.size > 0) {
      releasePressed(event, false);
      return;
    }
    const button = matchScopedButton(event.target);
    if (!button || button.disabled || !motionAllowedFor("feedback")) return;
    const motionRate = readMotionScale() || 1;
    const restScale = hoveredButtons.has(button) ? 1.07 : 1;
    for (const svg of button.querySelectorAll?.("svg[data-csb-morph]") || []) {
      if (svg.classList?.contains?.("csb-mark-svg")) continue;
      const morphId = svg.getAttribute?.("data-csb-morph");
      if (morphId === "trash-2") {
        runMotionSpring(
          svg,
          { scale: [0.88, 1.08, restScale], rotate: [0, -7, 5, 0] },
          { visualDuration: 0.32, bounce: 0.3, scale: motionRate },
        );
      } else {
        runMotionSpring(
          svg,
          { scale: [0.88, 1.11, restScale] },
          { visualDuration: 0.26, bounce: 0.36, scale: motionRate },
        );
      }
    }
  }

  function onPointerCancel() {
    releasePressed(null, true);
  }

  function onFocusIn(event) {
    const button = matchScopedButton(event.target);
    if (!button) return;
    let visibleFocus = false;
    try {
      visibleFocus = button.matches?.(":focus-visible") ?? false;
    } catch {}
    if (!visibleFocus) return;
    focusedButtons.add(button);
    syncButton(button);
  }

  function onFocusOut(event) {
    const button = matchScopedButton(event.target);
    if (!button || !focusedButtons.has(button)) return;
    focusedButtons.delete(button);
    syncButton(button);
  }

  function onVisibilityChange() {
    if (!cse?.paused?.() && doc.visibilityState !== "hidden") return;
    frameCancel?.();
    frameCancel = null;
    for (const record of [...activeSvgs]) {
      const state = computeState(record.svg, record.spec);
      record.lastState = state;
      for (const layer of record.layers) layer.snapToState(state);
    }
    activeSvgs.clear();
  }

  doc.addEventListener?.("pointerover", onPointerOver, true);
  doc.addEventListener?.("pointerout", onPointerOut, true);
  doc.addEventListener?.("pointerdown", onPointerDown, true);
  doc.addEventListener?.("pointerup", onPointerUp, true);
  doc.addEventListener?.("pointercancel", onPointerCancel, true);
  env?.addEventListener?.("blur", onPointerCancel);
  doc.addEventListener?.("focusin", onFocusIn, true);
  doc.addEventListener?.("focusout", onFocusOut, true);
  const offActivity = cse?.onActivity?.(onVisibilityChange);
  doc.addEventListener?.("visibilitychange", onVisibilityChange);

  let observer = null;
  if (typeof env?.MutationObserver === "function" && doc.body) {
    observer = new env.MutationObserver((records) => {
      const seenTargets = new Set();
      for (let idx = 0; idx < records.length; idx++) {
        const rec = records[idx];
        if (rec.type === "attributes") {
          const target = rec.target;
          if (!target || seenTargets.has(target)) continue;
          seenTargets.add(target);
          if (!target.closest?.(rootSelector)) continue;
          if (rec.attributeName === "data-open" || rec.attributeName === "data-density") {
            syncSvg(target, false);
          } else if (
            rec.attributeName === "aria-expanded" ||
            rec.attributeName === "aria-pressed" ||
            rec.attributeName === "disabled"
          ) {
            syncSubtree(target, false);
          }
        } else if (rec.type === "childList") {
          for (const added of rec.addedNodes) {
            if (added?.nodeType !== 1) continue;
            if (added.closest?.("[data-chat-flow-kind]")) continue;
            if (added.matches?.(rootSelector) || added.closest?.(rootSelector)) {
              syncSubtree(added, true);
            } else if (added.querySelector?.(rootSelector)) {
              for (const nav of added.querySelectorAll(rootSelector)) syncSubtree(nav, true);
            }
          }
        }
      }
    });
    observer.observe(doc.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-open", "data-density", "aria-expanded", "aria-pressed", "disabled"],
    });
  }

  for (const nav of doc.querySelectorAll?.(rootSelector) || []) {
    syncSubtree(nav, true);
  }

  // Expose live theme morph controller onto window bridge for themeToggle.js.
  const themeMorph = createThemeMorphController({
    env,
    motionScale: readMotionScale,
    scheduleFrame: scheduleTick,
    isReduced: () => !motionAllowedFor("theme"),
  });
  const previousThemeHook = env.__CLAUDE_SUITE_THEME_MORPH__;
  env.__CLAUDE_SUITE_THEME_MORPH__ = themeMorph;
  let prewarmCancel = null;
  if (typeof env.__CLAUDE_SUITE_THEME_PREWARM__ === "function") {
    const triggerPrewarm = () => {
      prewarmCancel = null;
      if (!disposed) env.__CLAUDE_SUITE_THEME_PREWARM__?.();
    };
    if (typeof env.requestIdleCallback === "function") {
      const idleId = env.requestIdleCallback(triggerPrewarm, { timeout: 500 });
      prewarmCancel = () => env.cancelIdleCallback?.(idleId);
    } else if (typeof env.setTimeout === "function") {
      const timerId = env.setTimeout(triggerPrewarm, 60);
      prewarmCancel = () => env.clearTimeout?.(timerId);
    }
  }

  return function disposeIconMorph() {
    if (disposed) return;
    disposed = true;
    if (prewarmCancel) {
      prewarmCancel();
      prewarmCancel = null;
    }
    if (env.__CLAUDE_SUITE_THEME_MORPH__ === themeMorph) {
      if (previousThemeHook) env.__CLAUDE_SUITE_THEME_MORPH__ = previousThemeHook;
      else delete env.__CLAUDE_SUITE_THEME_MORPH__;
    }
    themeMorph.dispose();
    activeSvgs.clear();
    if (frameCancel) {
      frameCancel();
      frameCancel = null;
    }
    observer?.disconnect?.();
    doc.removeEventListener?.("pointerover", onPointerOver, true);
    doc.removeEventListener?.("pointerout", onPointerOut, true);
    doc.removeEventListener?.("pointerdown", onPointerDown, true);
    doc.removeEventListener?.("pointerup", onPointerUp, true);
    doc.removeEventListener?.("pointercancel", onPointerCancel, true);
    env?.removeEventListener?.("blur", onPointerCancel);
    doc.removeEventListener?.("focusin", onFocusIn, true);
    doc.removeEventListener?.("focusout", onFocusOut, true);
    offActivity?.();
    doc.removeEventListener?.("visibilitychange", onVisibilityChange);
    pressedButtons.clear();
    for (const svg of trackedSvgs) {
      stopMotionControl(svg);
      svg.removeAttribute?.("data-csb-morph-live");
    }
    trackedSvgs.clear();
  };
}

/**
 * Pure deterministic frame sampler for testing and visual frame-sheet verification.
 * Evaluates all layers of an icon at progress `t` in [0, 1] between two named states.
 */
export function sampleIconPose(morphId, fromState, toState, progress) {
  const spec = ICON_CATALOG[morphId];
  if (!spec) throw new Error(`Unknown morph icon: ${morphId}`);
  const sampleCount = spec.samples || DEFAULT_SAMPLES;
  const clamped = clampNumber(progress, 0, 1);
  return spec.layers.map((layer) => {
    const resolveEnd = (stateName) => {
      const entry = layer.states[stateName] ?? layer.states.rest;
      return Array.isArray(entry) ? entry[entry.length - 1].d : entry;
    };
    const fromD = resolveEnd(fromState);
    const toEntry = layer.states[toState] ?? layer.states.rest;
    if (layer.mode === "pivot") {
      const fromPose = layer.pivot.states[fromState] || layer.pivot.states.rest;
      const toPose = layer.pivot.states[toState] || layer.pivot.states.rest;
      const toD = resolveEnd(toState);
      const deg = fromPose.deg + (toPose.deg - fromPose.deg) * clamped;
      const shiftX = fromPose.dx + (toPose.dx - fromPose.dx) * clamped;
      const shiftY = fromPose.dy + (toPose.dy - fromPose.dy) * clamped;
      if (clamped <= 0 && fromPose.deg === 0 && fromPose.dx === 0 && fromPose.dy === 0) {
        return getCanonicalPath(fromD);
      }
      if (clamped >= 1 && toPose.deg === 0 && toPose.dx === 0 && toPose.dy === 0) {
        return getCanonicalPath(toD);
      }
      const plan = getMorphPlan(fromD, toD, sampleCount);
      const out = allocOutputs(plan);
      interpPolar(plan, clamped, out);
      applyPivotTransform(out, layer.pivot.cx, layer.pivot.cy, deg, shiftX, shiftY);
      return serialize(
        out,
        plan.items.map((item) => item.closed),
      );
    }
    if (Array.isArray(toEntry) && toEntry.length > 1) {
      // Sample multi-stage sequence smoothly across [0, 1].
      const splitPoint = 0.32;
      if (clamped <= 0) return layer.emptyAtRest && fromState === "rest" ? "" : getCanonicalPath(fromD);
      if (clamped >= 1) return getCanonicalPath(toEntry[toEntry.length - 1].d);
      if (clamped < splitPoint) {
        const localT = clamped / splitPoint;
        const plan = getMorphPlan(fromD, toEntry[0].d, sampleCount);
        const out = allocOutputs(plan);
        interpPolar(plan, localT, out);
        return serialize(out, plan.items.map((item) => item.closed));
      }
      const localT = (clamped - splitPoint) / (1 - splitPoint);
      const plan = getMorphPlan(toEntry[0].d, toEntry[1].d, sampleCount);
      const out = allocOutputs(plan);
      interpPolar(plan, localT, out);
      return serialize(out, plan.items.map((item) => item.closed));
    }
    const toD = resolveEnd(toState);
    if (clamped <= 0) {
      return layer.emptyAtRest && fromState === "rest" ? "" : getCanonicalPath(fromD);
    }
    if (clamped >= 1) {
      if (layer.emptyAtRest && toState === "rest") return "";
      return getCanonicalPath(layer.canonical?.[toState] || toD);
    }
    const plan = getMorphPlan(fromD, toD, sampleCount);
    const out = allocOutputs(plan);
    interpPolar(plan, clamped, out);
    return serialize(
      out,
      plan.items.map((item) => item.closed),
    );
  });
}
