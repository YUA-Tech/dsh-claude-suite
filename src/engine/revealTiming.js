export const FADE_DURATION_MS = 220;
export const FADE_BUCKETS = 32;
export const FADE_FLOOR = 0;
export const FADE_TAIL_MIN = 24;
export const FADE_TAIL_MAX = 96;
// One reveal unit is scheduled every `FADE_SPACING_MS` when nothing is known
// about the arrival rate, and the spacing follows the rate between these bounds
// so the wave glides smoothly character by character across batches.
export const FADE_SPACING_MS = 12;
export const FADE_SPACING_MIN_MS = 2;
export const FADE_SPACING_MAX_MS = 24;
// The wave may run at most this far ahead of the text that is already on screen.
// Beyond it the whole pending schedule is compressed proportionally rather than
// snapping chunks onto the page all at once.
export const FADE_CATCHUP_MS = 240;
// When a reply stops streaming, whatever is still fading settles smoothly within this.
export const FADE_SETTLE_MS = 120;
export const FADE_ITEM_CAP = 320;
export const FADE_EXCLUDED_SELECTOR =
  'a,[href],[role="link"],pre,code,kbd,samp,var,mark,del,ins,math,.katex,.katex-display,mjx-container,.shiki,.hljs,[class*="hljs-"],.token,[data-highlighted],svg,script,style,textarea,input,button,select,[role="button"],[contenteditable],[hidden],[aria-hidden="true"]';

// The opacity a unit has at a point of its fade. The curve is an ease-in-out: the
// newest units hold near the readable floor, the middle of the wave carries the
// gradient, and the last buckets land on full opacity in single-point steps. The
// logarithmic curve this replaced rose fastest at the very end, so the last bucket
// was a seven-point jump from 93% to 100% — a brightness pop at the moment the
// text is supposed to be settling.
export function fadeOpacity(progress) {
  const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 1;
  return FADE_FLOOR + (1 - FADE_FLOOR) * p * p * (3 - 2 * p);
}

// Kept under the old name for callers that imported it; the shape is the one above.
export const logarithmicOpacity = fadeOpacity;

// Opacity of each bucket, taken at the middle of the progress range it covers —
// the bucket is a slice of the timeline, not a slice of the opacity axis — and
// forced strictly increasing: two adjacent buckets that painted the same opacity
// would be a wasted highlight set and a visible plateau.
export const FADE_BUCKET_PCTS = Object.freeze(
  (() => {
    const floorPct = Math.round(FADE_FLOOR * 100);
    const pcts = [];
    for (let index = 0; index < FADE_BUCKETS; index++) {
      pcts.push(Math.max(floorPct, Math.min(100, Math.round(fadeOpacity((index + 0.5) / FADE_BUCKETS) * 100))));
    }
    // Both ends are pinned before anything is spread: the first bucket is the
    // readable floor and the last one is full opacity. The forward pass then makes
    // the sequence strictly increasing, and the backward pass takes back whatever
    // that pushed past 100 — a bucket at 101% is not a colour.
    pcts[0] = floorPct;
    pcts[FADE_BUCKETS - 1] = 100;
    for (let i = 1; i < pcts.length; i++) {
      if (pcts[i] <= pcts[i - 1]) pcts[i] = pcts[i - 1] + 1;
    }
    // The forward pass can push the last bucket past full opacity; the pin wins and
    // the buckets behind it step down instead, which keeps the sequence strictly
    // increasing without any value leaving the range.
    pcts[FADE_BUCKETS - 1] = 100;
    for (let i = pcts.length - 2; i >= 0; i--) {
      if (pcts[i] >= pcts[i + 1]) pcts[i] = pcts[i + 1] - 1;
    }
    return pcts;
  })(),
);
// A second, much quieter channel on the same timeline: the newest units sit on a
// warm wash that is gone before they settle. It is a tint, not a glow — no blur,
// no shadow, no texture — and it is driven by the same bucket as the opacity, so
// there is still exactly one owner of the entrance. The last buckets carry none,
// which is what makes the settled text identical to text that never streamed.
export const FADE_WASH_MAX_PCT = 4;
export const FADE_WASH_PCTS = Object.freeze(
  (() => {
    const pcts = [];
    for (let index = 0; index < FADE_BUCKETS; index++) {
      const p = (index + 0.5) / FADE_BUCKETS;
      // Cubic, not quadratic: the wash is a warm arrival on the newest units, and
      // a slower decay leaves it spread across a whole line, where a highlight
      // background reads as a selected block rather than as a tint.
      pcts.push(Math.round(FADE_WASH_MAX_PCT * (1 - p) * (1 - p) * (1 - p)));
    }
    for (let i = 1; i < pcts.length; i++) {
      if (pcts[i] > pcts[i - 1]) pcts[i] = pcts[i - 1];
    }
    pcts[FADE_BUCKETS - 1] = 0;
    return pcts;
  })(),
);
// The ink is a theme colour, not `currentColor`, and that is a measured constraint
// rather than a preference: in Chromium a highlight rule that puts `currentColor`
// inside a colour function resolves it to the initial colour, so
// `color-mix(in srgb, currentColor 42%, transparent)` paints the fading text
// black — invisible on a dark theme. `--cs-reveal-ink` carries the base ink and
// the leading edge mixes a subtle warm stroke into it instead of a box wash.
export const FADE_HIGHLIGHT_CSS = FADE_BUCKET_PCTS.map((pct, i) => {
  const selector = `:is([data-streaming],[data-cs-fade-end])::highlight(cs-fade-${i})`;
  if (pct <= 0) {
    return `${selector}{color:transparent;background-color:transparent}`;
  }
  const p = (i + 0.5) / FADE_BUCKETS;
  const warm = Math.round(24 * (1 - p) * (1 - p));
  const ink = warm > 0
    ? `color-mix(in srgb,var(--cs-reveal-ink,var(--dsw-alias-label-primary,currentColor)) ${100 - warm}%,var(--cs-reveal-wash,var(--dsw-alias-brand-primary,#ad5539)))`
    : "var(--cs-reveal-ink,var(--dsw-alias-label-primary,currentColor))";
  const washPct = FADE_WASH_PCTS[i];
  return `${selector}{color:color-mix(in srgb,${ink} ${pct}%,transparent);background-color:color-mix(in srgb,var(--cs-reveal-wash,var(--dsw-alias-brand-primary,#ad5539)) ${washPct}%,transparent)}`;
}).join("");

export function bucketFor(progress) {
  const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 1;
  return Math.max(0, Math.min(FADE_BUCKETS - 1, Math.floor(p * FADE_BUCKETS)));
}

// How many characters may be in transition at once. A slow reply keeps a short
// tail so the reveal stays granular; a fast one widens it so the wave can cover
// what arrived without dropping any of it.
export function fadeTailSize(speedCps) {
  const speed = Number.isFinite(speedCps) ? Math.max(0, speedCps) : 0;
  return Math.min(
    FADE_TAIL_MAX,
    Math.max(FADE_TAIL_MIN, Math.ceil((speed * FADE_DURATION_MS) / 1000)),
  );
}

// Spacing between reveal units, and how many characters one unit may carry.
// At normal speed a unit is a single grapheme and the wave matches the arrival
// rate; a burst is merged into fewer, larger units so the whole batch still
// reveals as one sweep instead of hundreds of separate animations.
export function revealPlan({ chars, rateCps } = {}) {
  const count = Number.isFinite(chars) && chars > 0 ? chars : 0;
  const rate = Number.isFinite(rateCps) && rateCps > 0 ? rateCps : 0;
  const spacing =
    rate > 0
      ? Math.min(FADE_SPACING_MAX_MS, Math.max(FADE_SPACING_MIN_MS, 1000 / rate))
      : FADE_SPACING_MS;
  const maxUnits = Math.max(1, fadeTailSize(rate));
  const unitSize = Math.max(1, Math.ceil(count / maxUnits));
  return { spacing, unitSize, maxUnits };
}

// A fast reply shortens the ramp so the tail settles sooner; the floor keeps the
// text readable either way, so this only trades softness for promptness.
export function revealDuration(rateCps) {
  const rate = Number.isFinite(rateCps) && rateCps > 0 ? rateCps : 0;
  const t = Math.min(1, Math.max(0, (rate - 150) / 600));
  return Math.round(FADE_DURATION_MS - 50 * t);
}

// Reading cadence: the wave is not a metronome. After a clause mark it takes a
// short breath, after a sentence mark a longer one (the same pacing idea as
// typing libraries' punctuation pauses). The value is extra spacing, as a
// fraction of one spacing step: speed presets therefore scale it and the
// catch-up compression still fits the whole schedule into its window.
export function revealBeat(text) {
  if (!text) return 0;
  let end = text.length;
  while (end > 0 && /[\s”’\"'」』）)\]】》〉»›]/.test(text[end - 1])) end--;
  if (end <= 0) return /[\r\n]/.test(text) ? 1.2 : 0;
  const c = text[end - 1];
  if ("。！？.!?".includes(c)) return 1.2;
  if ("；;…—".includes(c)) return 0.9;
  if ("，,、：:".includes(c)) return 0.55;
  return 0;
}

