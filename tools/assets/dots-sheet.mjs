// Renders the six Corner Dots states to an SVG contact sheet from the pure
// geometry module, so the visual claim is backed by the same functions the
// runtime uses rather than by a hand-drawn illustration.
//
//   node tools/assets/dots-sheet.mjs > evidence/corner-dots.svg

import * as dots from "../../src/engine/cornerDots.js";

const SCALE = 4;
const SIZE = 48;
const COLUMNS = 9;
const ORDER = dots.DOT_STATE_ORDER;
const samples = [];
for (let i = 0; i < COLUMNS; i++) samples.push(i / COLUMNS);

const width = COLUMNS * (SIZE * SCALE + 8) + 24;
const height = ORDER.length * (SIZE * SCALE + 26) + 24;
const out = [];
out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`);
out.push(`<rect width="100%" height="100%" fill="#fffdfa"/>`);
out.push(`<g font-family="ui-sans-serif, system-ui" font-size="9" fill="#8a7c6d">`);
ORDER.forEach((state, row) => {
  const y = 24 + row * (SIZE * SCALE + 26);
  out.push(`<text x="12" y="${y + 10}">${state}</text>`);
  samples.forEach((phase, col) => {
    const x = 12 + col * (SIZE * SCALE + 8);
    const pose = dots.poseFor(state, phase);
    const dotList = Array.isArray(pose) ? pose : pose.dots || [pose];
    out.push(`<rect x="${x}" y="${y}" width="${SIZE * SCALE}" height="${SIZE * SCALE}" rx="6" fill="#fffefb" stroke="#efe5d6"/>`);
    for (const dot of dotList) {
      // Poses are {cx, cy, rx, ry} in the 48px box; an ellipse keeps the squash
      // that some states (write, read) use to show contact with the baseline.
      out.push(
        `<ellipse cx="${(x + dot.cx * SCALE).toFixed(2)}" cy="${(y + dot.cy * SCALE).toFixed(2)}" rx="${(dot.rx * SCALE).toFixed(2)}" ry="${(dot.ry * SCALE).toFixed(2)}" fill="#b65d40" fill-opacity="${(0.5 + 0.5 * (Math.max(dot.rx, dot.ry) / 4.8)).toFixed(3)}"/>`,
      );
    }
  });
});
out.push(`</g></svg>`);
console.log(out.join("\n"));
