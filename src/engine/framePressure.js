// Frame pressure changes the budget for new work, never the user's motion setting.
export function createFramePressure(env, onChange) {
  let level = 0, samples = 0, busy = 0, healthy = 0;
  let lastSample = 0, lastRise = -Infinity, timer = null;
  const now = () => env.performance?.now?.() ?? Date.now();

  function cancelIdle() {
    if (timer !== null) env.clearTimeout(timer);
    timer = null;
  }
  function change(next) {
    if (level === next) return;
    if (next > level) lastRise = lastSample;
    level = next;
    busy = healthy = 0;
    if (!level) cancelIdle();
    onChange(level);
  }
  function armIdle() {
    if (!level || timer !== null || !env.setTimeout || !env.clearTimeout) return;
    const handle = env.setTimeout(() => {
      if (timer !== handle) return;
      timer = null;
      if (now() - lastSample >= 4400) change(0);
      else armIdle();
    }, 4500);
    timer = handle;
  }
  function sample(cost, interval, gap = 0) {
    if (!Number.isFinite(cost) || !Number.isFinite(interval) || interval <= 0) return;
    if (++samples <= 3) return;
    lastSample = now();
    const frame = Math.max(3, interval);
    if (cost > Math.max(2, frame * .48) || gap > frame * 1.8) {
      healthy = 0;
      if (++busy >= 4 && level < 2) change(level + 1);
    } else if (cost < frame * .2 && (!gap || gap < Math.max(8, frame * 1.6))) {
      busy = 0;
      if (++healthy >= 8 && level && lastSample - lastRise >= 3000) change(level - 1);
    } else busy = healthy = 0;
    armIdle();
  }
  function reset(notify = false) {
    cancelIdle();
    busy = healthy = samples = lastSample = 0;
    lastRise = -Infinity;
    if (notify) change(0);
    else level = 0;
  }
  return { sample, reset };
}
