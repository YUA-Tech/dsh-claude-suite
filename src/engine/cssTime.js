// Computed custom properties may use seconds after CSS minification.
export function cssMillis(raw, fallback) {
  const match = /^([+]?(?:\d*\.)?\d+)(ms|s)?$/i.exec(String(raw).trim());
  if (!match) return fallback;
  const ms = Number(match[1]) * (match[2]?.toLowerCase() === "s" ? 1000 : 1);
  return Number.isFinite(ms) ? ms : fallback;
}
