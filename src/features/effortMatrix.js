const HEIGHT = 26,
  ROWS = 5,
  FLASH_PERIOD = 1.45,
  FLOW_PERIOD = 4,
  ENTRANCE_SECONDS = 0.15,
  BANDS = 9,
  ROW_PHASE = 0.03,
  JITTER = 0.05,
  PEAK_BASE = 62,
  PEAK_RANGE = 22,
  ENTRANCE_BOOST = 0.9,
  FLOW_BOOST = 0.95;
function bezier(i, C, F, O, n) {
  const w = Math.max(0, Math.min(1, n));
  if (w <= 0) return 0;
  if (w >= 1) return 1;
  const M = (De) => {
      const Ze = 1 - De;
      return 3 * Ze * Ze * De * i + 3 * Ze * De * De * F + De * De * De;
    },
    re = (De) => {
      const Ze = 1 - De;
      return 3 * Ze * Ze * De * C + 3 * Ze * De * De * O + De * De * De;
    };
  let he = 0,
    He = 1;
  for (let index = 0; index < 12; index++) {
    const Ze = (he + He) * 0.5;
    M(Ze) < w ? (he = Ze) : (He = Ze);
  }
  return re((he + He) * 0.5);
}
// Build only for FLOW_PERIOD moving matrix. Reuse both easing curves across panes.
function matrixEase(x1, y1, x2, y2) {
  let values;
  return (progress) => {
    if (progress <= 0 || progress >= 1) return progress <= 0 ? 0 : 1;
    if (!values) {
      values = new Float32Array(513);
      for (let index = 0; index <= 512; index++)
        values[index] = bezier(x1, y1, x2, y2, index / 512);
    }
    const x = progress * 512,
      i = Math.floor(x);
    return values[i] + (values[i + 1] - values[i]) * (x - i);
  };
}
export const flashEase = matrixEase(0.42, 0, 0.58, 1),
  entranceEase = matrixEase(0.25, 0.1, 0.25, 1);
function noise(i, C, F) {
  let O =
    Math.imul(i + 1, 2654435761) ^
    Math.imul(C + 1, 2246822507) ^
    Math.imul(F + 1, 668265263);
  return (
    (O = Math.imul(O ^ (O >>> 15), 625341585)),
    (O ^= O >>> 13),
    (O >>> 0) / 4294967296
  );
}
function smoothStep(i, C, F) {
  const O = Math.min(1, Math.max(0, (F - i) / (C - i)));
  return O * O * (3 - 2 * O);
}
function flowIntensity(i, C, F) {
  const O = Math.min(BANDS - 1, Math.floor(F * BANDS)),
    n = noise(O, i, 6),
    w = noise(i, C, 7);
  return 0.04 + smoothStep(0.46, 0.58, n * 0.4 + w * 0.6) * 0.92;
}
function edgeFade(i) {
  if (i <= 0.05) return 0;
  if (i >= 0.75) return 1;
  const C = (i - 0.05) / 0.7;
  return C * C * (3 - 2 * C);
}
export function solveMatrixField(widthDev, C) {
  const dpr = Math.max(1, Math.min(2, C || 1)),
    O = Math.max(1, Math.round(1 * dpr)),
    n = Math.max(1, Math.round(0.5 * dpr)),
    heightDev = Math.round(HEIGHT * dpr),
    M = Math.max(3, Math.floor((heightDev - 2 * n - (ROWS - 1) * O) / ROWS)),
    re = Math.max(1, Math.floor((widthDev + O) / (M + O))),
    he = widthDev - (re * M + (re - 1) * O),
    He = heightDev - (ROWS * M + (ROWS - 1) * O),
    De = Math.floor(he / 2),
    Ze = Math.floor(He / 2),
    blocks = [];
  for (let index = 0; index < ROWS; index++)
    for (let Me = 0; Me < re; Me++) {
      const Ne = re > 1 ? Me / (re - 1) : 1;
      const fade = index ? blocks[Me].fade : edgeFade(Ne);
      blocks.push({
        x: De + Me * (M + O),
        y: Ze + index * (M + O),
        size: M,
        peak: (100 - (PEAK_BASE - noise(index, Me, 1) * PEAK_RANGE)) / 100,
        flashDelay:
          noise(index, Me, 2) * FLASH_PERIOD * 0.95 + FLASH_PERIOD * 0.21,
        flashDur: FLASH_PERIOD * (0.92 + noise(index, Me, 3) * 0.16),
        entrance:
          (1 - Ne) * FLASH_PERIOD * 0.31 +
          noise(index, Me, 4) * FLASH_PERIOD * 0.055,
        flowOffset:
          Ne * FLOW_PERIOD +
          index * FLOW_PERIOD * ROW_PHASE +
          noise(index, Me, 5) * FLOW_PERIOD * JITTER,
        flowStrength: flowIntensity(index, Me, Ne),
        fade,
        lightAlpha: index ? blocks[Me].lightAlpha : (fade * 0.84).toFixed(3),
        darkAlpha: index ? blocks[Me].darkAlpha : (fade * 0.92).toFixed(3),
      });
    }
  return {
    widthDev,
    heightDev,
    dpr,
    blocks,
  };
}
function flashAt(i, C) {
  let F = ((C - i.flashDelay) / i.flashDur) % 1;
  F < 0 && (F += 1);
  let O = 0;
  return (
    F >= 0.14 && F < 0.2
      ? (O = flashEase((F - 0.14) / 0.06))
      : F >= 0.2 && F <= 0.34
        ? (O = 1)
        : F > 0.34 && F < 1 && (O = 1 - flashEase((F - 0.34) / 0.66)),
    i.peak * O
  );
}
function flowAt(i, C) {
  let F = ((C + i.flowOffset) / FLOW_PERIOD) % 1;
  F < 0 && (F += 1);
  const O = i.flowStrength * FLOW_BOOST;
  return F < 0.03 ? O * (F / 0.03) : F < 0.06 ? O * (1 - (F - 0.03) / 0.03) : 0;
}
function opacityAt(i) {
  return i <= 0 ? 0 : i >= 1 ? 1 : entranceEase(i);
}
function glowAt(i) {
  return i <= 0 || i >= 1
    ? 0
    : i < 0.3
      ? ENTRANCE_BOOST * entranceEase(i / 0.3)
      : ENTRANCE_BOOST * (1 - entranceEase((i - 0.3) / 0.7));
}
function isDark(i) {
  return !!(
    i.body?.hasAttribute("data-ds-dark-theme") ||
    i.documentElement?.getAttribute("data-theme") === "dark"
  );
}

const pale = [255, 255, 255],
  warm = [246, 238, 255],
  fallback = [163, 89, 255];
function channel(base, target, flash, glow) {
  const shade = base + (target - base) * flash;
  return Math.round(shade + (target - shade) * glow);
}

// The canvas is dedicated to this field. Preserve every rectangle and alpha rounding.
export function paintMatrix(
  canvas,
  palette,
  visible,
  start,
  state,
  env,
  still,
) {
  if (!canvas?.isConnected) return;
  if (state.canvas !== canvas) {
    state.fallbackWidth = 0;
    state.canvas = canvas;
    state.ctx = null;
    state.painted = false;
  }
  if (!visible) {
    if (state.ctx && state.painted)
      state.ctx.clearRect(0, 0, canvas.width, canvas.height);
    state.painted = false;
    return;
  }
  let ctx;
  try {
    ctx = state.ctx ??= canvas.getContext("2d");
  } catch {
    return;
  }
  if (!ctx) return;
  const dpr = Math.max(1, Math.min(2, env.devicePixelRatio || 1));
  const width = Math.round(
    Math.max(1, Math.round(state.width || (state.fallbackWidth ||= canvas.clientWidth || 228))) * dpr,
  );
  const height = Math.round(HEIGHT * dpr);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  ctx.clearRect(0, 0, width, height);
  state.painted = true;
  if (state.field?.widthDev !== width || state.field.dpr !== dpr)
    state.field = solveMatrixField(width, dpr);
  const dark = isDark(canvas.ownerDocument);
  const base = (dark ? palette.rgb : palette.lightRgb) || fallback;
  const target = dark ? warm : pale;
  const elapsed = still
    ? 10
    : Math.max(0, ((env.performance?.now() ?? Date.now()) - start) / 1000);
  const blocks = state.field.blocks;

  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    if (block.fade <= 0.002) continue;
    let alpha = dark ? block.darkAlpha : block.lightAlpha;
    let entranceGlow = 0;
    if (!still && elapsed < block.entrance + ENTRANCE_SECONDS) {
      const phase = (elapsed - block.entrance) / ENTRANCE_SECONDS;
      const opacity = opacityAt(phase);
      if (opacity <= 0.002) continue;
      alpha = (block.fade * opacity * (dark ? 0.92 : 0.84)).toFixed(3);
      entranceGlow = glowAt(phase);
    }
    const flash = still ? block.peak * 0.28 : flashAt(block, elapsed);
    const flow = still ? 0 : flowAt(block, elapsed);
    const glow = entranceGlow + flow - entranceGlow * flow;
    const red = channel(base[0], target[0], flash, glow);
    const green = channel(base[1], target[1], flash, glow);
    const blue = channel(base[2], target[2], flash, glow);
    ctx.fillStyle =
      "rgba(" + red + "," + green + "," + blue + "," + alpha + ")";
    ctx.fillRect(block.x, block.y, block.size, block.size);
  }
}
