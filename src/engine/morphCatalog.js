// Pure geometric morph catalog for DSH Claude Suite icons.
// All resting geometry matches Lucide 0.468.0 (see NOTICE.md) in a 24x24 box.
// MarkIcon (sidebar collapse button) is deliberately excluded from this catalog.

export const SPRING_PROFILES = Object.freeze({
  hoverEnter: Object.freeze({ stiffness: 340, damping: 25 }),
  hoverExit: Object.freeze({ stiffness: 300, damping: 27 }),
  stateEnter: Object.freeze({ stiffness: 260, damping: 24 }),
  stateExit: Object.freeze({ stiffness: 250, damping: 25 }),
  snapDock: Object.freeze({ stiffness: 380, damping: 24 }),
  anticipation: Object.freeze({ stiffness: 420, damping: 28 }),
  horology: Object.freeze({ stiffness: 220, damping: 23 }),
  theme: Object.freeze({ stiffness: 128, damping: 20.5 }),
});

function buildIconCatalog() {
const CIRCLE = (cx, cy, radius) => {
  const startX = Number((cx + radius).toFixed(3));
  const oppositeX = Number((cx - radius).toFixed(3));
  const rFixed = Number(radius.toFixed(3));
  const cyFixed = Number(cy.toFixed(3));
  return `M${startX} ${cyFixed}A${rFixed} ${rFixed} 0 1 0 ${oppositeX} ${cyFixed}A${rFixed} ${rFixed} 0 1 0 ${startX} ${cyFixed}Z`;
};

const ROUND_RECT = (left, top, width, height, radius) => {
  const right = Number((left + width).toFixed(3));
  const bottom = Number((top + height).toFixed(3));
  const innerLeft = Number((left + radius).toFixed(3));
  const innerRight = Number((right - radius).toFixed(3));
  const innerTop = Number((top + radius).toFixed(3));
  const innerBottom = Number((bottom - radius).toFixed(3));
  const rad = Number(radius.toFixed(3));
  return (
    `M${innerLeft} ${top}H${innerRight}` +
    `A${rad} ${rad} 0 0 1 ${right} ${innerTop}` +
    `V${innerBottom}` +
    `A${rad} ${rad} 0 0 1 ${innerRight} ${bottom}` +
    `H${innerLeft}` +
    `A${rad} ${rad} 0 0 1 ${left} ${innerBottom}` +
    `V${innerTop}` +
    `A${rad} ${rad} 0 0 1 ${innerLeft} ${top}Z`
  );
};

// Rotate an open/closed simple polyline or transform coordinates helper for exact target authoring.
function rotatePoint(pointX, pointY, pivotX, pivotY, angleDeg) {
  const radians = (angleDeg * Math.PI) / 180;
  const cosVal = Math.cos(radians);
  const sinVal = Math.sin(radians);
  const deltaX = pointX - pivotX;
  const deltaY = pointY - pivotY;
  return [
    Number((pivotX + deltaX * cosVal - deltaY * sinVal).toFixed(3)),
    Number((pivotY + deltaX * sinVal + deltaY * cosVal).toFixed(3)),
  ];
}

// Exact Lucide square-pen pen contour transformed smoothly by (shiftX, shiftY, deg around nib).
// Resting nib is at (8.02, 15.98); tail cap center at (19.875, 4.125).
function buildPenPath(shiftX, shiftY, angleDeg, scaleFactor = 1) {
  const nibX = 8.02;
  const nibY = 15.98;
  const radians = (angleDeg * Math.PI) / 180;
  const cosVal = Math.cos(radians) * scaleFactor;
  const sinVal = Math.sin(radians) * scaleFactor;
  const mapPoint = (pointX, pointY) => {
    const relX = pointX - nibX;
    const relY = pointY - nibY;
    const mappedX = nibX + shiftX + relX * cosVal - relY * sinVal;
    const mappedY = nibY + shiftY + relX * sinVal + relY * cosVal;
    return `${Number(mappedX.toFixed(2))} ${Number(mappedY.toFixed(2))}`;
  };
  // Clean closed pen contour with rounded tail cap (visually identical to Lucide square-pen pen).
  const tailLeft = mapPoint(18.375, 2.625);
  const tailTop = mapPoint(20.6, 1.9);
  const tailRight = mapPoint(21.375, 5.625);
  const shoulderBottom = mapPoint(12.362, 14.639);
  const collarBottom = mapPoint(11.509, 15.144);
  const tipPoint = mapPoint(8.016, 15.984);
  const collarTop = mapPoint(8.856, 13.111);
  const shoulderTop = mapPoint(9.362, 12.259);
  return (
    `M${tailLeft}Q${tailTop} ${tailRight}` +
    `L${shoulderBottom}Q${collarBottom} ${tipPoint}` +
    `Q${collarTop} ${shoulderTop}Z`
  );
}

// Exact Lucide pencil contour + collar rotated around nib (2.4, 21.6).
function buildRenamePencilPath(shiftX, shiftY, angleDeg, scaleFactor = 1) {
  const nibX = 2.4;
  const nibY = 21.6;
  const radians = (angleDeg * Math.PI) / 180;
  const cosVal = Math.cos(radians) * scaleFactor;
  const sinVal = Math.sin(radians) * scaleFactor;
  const mapPoint = (pointX, pointY) => {
    const relX = pointX - nibX;
    const relY = pointY - nibY;
    const mappedX = nibX + shiftX + relX * cosVal - relY * sinVal;
    const mappedY = nibY + shiftY + relX * sinVal + relY * cosVal;
    return `${Number(mappedX.toFixed(2))} ${Number(mappedY.toFixed(2))}`;
  };
  const body =
    `M${mapPoint(17.188, 2.825)}` +
    `Q${mapPoint(19.95, 1.9)} ${mapPoint(21.174, 6.812)}` +
    `L${mapPoint(7.84, 20.15)}` +
    `Q${mapPoint(6.8, 20.75)} ${mapPoint(2.35, 21.65)}` +
    `Q${mapPoint(3.25, 17.2)} ${mapPoint(3.842, 16.174)}Z`;
  const collar = `M${mapPoint(15, 5)}L${mapPoint(19, 9)}`;
  return `${body} ${collar}`;
}

// Shared seam-free folder geometry:
// Closed state has ZERO inner horizontal crease; Layer 0 (back + spine + tab) stays rock-solid
// while Layer 1 (front cover C-bracket) tilts smoothly forward into exact Lucide folder-open.
const FOLDER_BACK_CLOSED =
  "M4 20a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v2";
const FOLDER_FRONT_CLOSED = "M4 20H20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2H11.8";

const FOLDER_BACK_PEEK =
  "M4 20a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H19a2 2 0 0 1 2 2v2";
const FOLDER_FRONT_PEEK =
  "M4 20H19.4a2 2 0 0 0 1.9-2l.9-7.3a2 2 0 0 0-1.9-2.3H9";

const FOLDER_BACK_OPEN =
  "M4 20a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2";
const FOLDER_FRONT_OPEN =
  "M4 20H18.45a2 2 0 0 0 1.95-1.5l1.54-6A2 2 0 0 0 20 10H9.24a2 2 0 0 0-1.74 1.1L6 14";

// View-options (sliders-horizontal): thumbs glide smoothly along their rails with zero scrambling.
const SLIDERS_RAILS_REST = "M3 5.5H21 M3 12H21 M3 18.5H21";
const SLIDERS_THUMBS_REST = "M8.5 3V8 M16 9.5V14.5 M10.5 16V21";
const SLIDERS_THUMBS_HOVER = "M13.5 3V8 M10.5 9.5V14.5 M14.5 16V21";
const SLIDERS_THUMBS_ACTIVE = "M15.5 2.7V8.3 M8.5 9.2V14.8 M15.5 15.7V21.3";
const SLIDERS_THUMBS_ACTIVE_HOVER = "M16.5 2.6V8.4 M7.5 9.1V14.9 M16.5 15.6V21.4";

// Batch-fold (list-checks): crisp checkmarks emphasize cleanly without ever tangling lines.
const BATCH_LINES_REST = "M12.5 7.5H21 M12.5 16.5H21";
const BATCH_LINES_HOVER = "M13.2 7.5H21.2 M13.2 16.5H21.2";
const BATCH_LINES_ACTIVE = "M13.5 7.5H20.5 M13.5 16.5H20.5";
const BATCH_LINES_ACTIVE_HOVER = "M14 7.5H21 M14 16.5H21";
const BATCH_CHECKS_REST = "M3 7.3L5.2 9.5L8.8 5.5 M3 16.3L5.2 18.5L8.8 14.5";
const BATCH_CHECKS_HOVER = "M2.8 7.2L5.3 9.7L9.3 5.3 M2.8 16.2L5.3 18.7L9.3 14.3";
const BATCH_CHECKS_ACTIVE = "M2.6 7.4L5.6 10.4L10.4 5.2 M2.6 16.4L5.6 19.4L10.4 14.2";
const BATCH_CHECKS_ACTIVE_HOVER = "M2.4 7.4L5.7 10.7L10.8 5 M2.4 16.4L5.7 19.7L10.8 14";

// Each icon entry defines:
// - kind: "hover" | "state" | "expand"
// - layers: array of layer specs, each matching a <path data-csb-morph-layer="i"> in icons.js.
//   Each layer has:
//   - mode: "morph" (Morphicons buildPlan + interpPolar) | "pivot" (continuous spring polar spin + optional shape morph)
//   - rest: canonical SVG d string at rest (exact Lucide)
//   - states: map of stateName -> d string (or array of stage objects for choreographed sequences)
//   - pivot: (for mode "pivot") { cx, cy, states: { rest: { deg, dx, dy }, hover: ..., active: ... } }
//   - emptyAtRest: true if path clears to "" once settled at rest (zero visual residue)
return Object.freeze({
  "square-pen": {
    kind: "hover",
    samples: 56,
    layers: [
      {
        mode: "morph",
        rest: "M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7",
        states: {
          rest: "M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7",
          hover: "M9.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5",
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        mode: "morph",
        rest: "M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z",
        states: {
          rest: "M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z",
          hover: [
            {
              d: buildPenPath(-0.4, 0.3, -3, 0.97),
              spring: SPRING_PROFILES.anticipation,
              advanceAt: 0.72,
            },
            {
              d: buildPenPath(2.4, -0.1, -6, 0.94),
              spring: { stiffness: 220, damping: 23 },
            },
          ],
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        mode: "morph",
        emptyAtRest: true,
        rest: "M7.6 16.4H7.7",
        states: {
          rest: "M7.6 16.4H7.7",
          hover: [
            {
              d: "M7.6 16.4H8.1",
              spring: SPRING_PROFILES.anticipation,
              advanceAt: 0.72,
            },
            {
              d: "M7.6 16.4H11.6",
              spring: { stiffness: 220, damping: 23 },
            },
          ],
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  blocks: {
    kind: "hover",
    samples: 48,
    layers: [
      {
        mode: "morph",
        rest: "M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3",
        states: {
          rest: "M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3",
          hover: "M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3",
        },
        springs: { enter: SPRING_PROFILES.snapDock, exit: SPRING_PROFILES.hoverExit },
      },
      {
        mode: "morph",
        rest: ROUND_RECT(14, 3, 7, 7, 1),
        states: {
          rest: ROUND_RECT(14, 3, 7, 7, 1),
          // Exact 7x7 tile glides diagonally (-4, +4) to dock flush into the L-socket (10..17, 7..14).
          hover: ROUND_RECT(10, 7, 7, 7, 1),
        },
        springs: { enter: SPRING_PROFILES.snapDock, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  "clock-3": {
    kind: "hover",
    samples: 40,
    layers: [
      {
        mode: "morph",
        rest: CIRCLE(12, 12, 10),
        states: {
          rest: CIRCLE(12, 12, 10),
          hover: CIRCLE(12, 12, 10.35),
        },
        springs: { enter: SPRING_PROFILES.horology, exit: SPRING_PROFILES.hoverExit },
      },
      {
        // Minute hand: true 360deg clockwise sweep around exact hub (12, 12) (3:00 -> 4:00)!
        mode: "pivot",
        rest: "M12 12L12 6",
        states: {
          rest: "M12 12L12 6",
          hover: "M12 12L12 6",
        },
        pivot: {
          cx: 12,
          cy: 12,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: 360, dx: 0, dy: 0 },
          },
        },
        springs: { enter: SPRING_PROFILES.horology, exit: { stiffness: 175, damping: 24 } },
      },
      {
        // Hour hand: realistic horological advance +30deg (3:00 -> 4:00) locked to (12, 12)!
        mode: "pivot",
        rest: "M12 12L16.5 12",
        states: {
          rest: "M12 12L16.5 12",
          hover: "M12 12L16.5 12",
        },
        pivot: {
          cx: 12,
          cy: 12,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: 30, dx: 0, dy: 0 },
          },
        },
        springs: { enter: SPRING_PROFILES.horology, exit: { stiffness: 175, damping: 24 } },
      },
    ],
  },

  search: {
    kind: "expand",
    samples: 48,
    layers: [
      {
        // Lens + mathematically welded handle (contact point = center + r * cos(45deg)) — ZERO gap!
        mode: "pivot",
        rest: `${CIRCLE(11, 11, 8)} M16.657 16.657L21 21`,
        states: {
          rest: `${CIRCLE(11, 11, 8)} M16.657 16.657L21 21`,
          hover: `${CIRCLE(10.5, 10.5, 8.5)} M16.51 16.51L21.3 21.3`,
          active: `${CIRCLE(10.6, 10.6, 8.3)} M16.47 16.47L21.1 21.1`,
          activeHover: `${CIRCLE(10.3, 10.3, 8.6)} M16.38 16.38L21.4 21.4`,
        },
        pivot: {
          cx: 16.657,
          cy: 16.657,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: -7, dx: -0.2, dy: -0.2 },
            active: { deg: -4, dx: 0, dy: 0 },
            activeHover: { deg: -9, dx: -0.2, dy: -0.2 },
          },
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        // Optical glass glint blooming inside upper-left arc of the lens!
        mode: "morph",
        emptyAtRest: true,
        rest: "M7.6 7.6A4.8 4.8 0 0 1 7.8 7.4",
        states: {
          rest: "M7.6 7.6A4.8 4.8 0 0 1 7.8 7.4",
          hover: "M6.5 9.2A4.4 4.4 0 0 1 10.5 6.1",
          active: "M6.8 9.2A4.2 4.2 0 0 1 10.8 6.4",
          activeHover: "M6.2 9.4A4.5 4.5 0 0 1 10.6 5.9",
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  "folder-fold": {
    kind: "state",
    samples: 56,
    layers: [
      {
        mode: "morph",
        rest: FOLDER_BACK_CLOSED,
        active: FOLDER_BACK_OPEN,
        states: {
          rest: FOLDER_BACK_CLOSED,
          hover: FOLDER_BACK_PEEK,
          active: FOLDER_BACK_OPEN,
          activeHover: FOLDER_BACK_OPEN,
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.stateExit },
      },
      {
        mode: "morph",
        rest: FOLDER_FRONT_CLOSED,
        active: FOLDER_FRONT_OPEN,
        states: {
          rest: FOLDER_FRONT_CLOSED,
          hover: FOLDER_FRONT_PEEK,
          active: FOLDER_FRONT_OPEN,
          activeHover:
            "M4 20H18.8a2 2 0 0 0 1.92-1.75l1.56-6.2A2 2 0 0 0 20.4 9.5H8.9a2 2 0 0 0-1.8 1.1L5.5 13.7",
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.stateExit },
      },
    ],
  },

  "folder-plus": {
    kind: "hover",
    samples: 48,
    layers: [
      {
        // Tabler/Phosphor-inspired clean folder shell with dedicated bottom-right cutout for '+'.
        mode: "morph",
        rest: "M12.2 19H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.66.88L11.6 6.4a1.5 1.5 0 0 0 1.25.6H19a2 2 0 0 1 2 2V11.8",
        states: {
          rest: "M12.2 19H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.66.88L11.6 6.4a1.5 1.5 0 0 0 1.25.6H19a2 2 0 0 1 2 2V11.8",
          hover:
            "M11.6 19H5a2 2 0 0 1-2-2V5.4a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.66.88L11.6 5.9a1.5 1.5 0 0 0 1.25.6H19a2 2 0 0 1 2 2V11.1",
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        // Dedicated bottom-right '+' badge: spins smoothly 90deg in its own clear pocket with zero stroke collision.
        mode: "pivot",
        rest: "M17.8 14.2V20.2 M14.8 17.2H20.8",
        states: {
          rest: "M17.8 14.2V20.2 M14.8 17.2H20.8",
          hover: "M17.8 14.0V20.4 M14.6 17.2H21.0",
        },
        pivot: {
          cx: 17.8,
          cy: 17.2,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: 90, dx: 0, dy: -0.3 },
          },
        },
        springs: { enter: { stiffness: 240, damping: 22 }, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  "view-options": {
    kind: "state",
    samples: 56,
    layers: [
      {
        mode: "morph",
        rest: SLIDERS_RAILS_REST,
        active: SLIDERS_RAILS_REST,
        states: {
          rest: SLIDERS_RAILS_REST,
          hover: SLIDERS_RAILS_REST,
          active: SLIDERS_RAILS_REST,
          activeHover: SLIDERS_RAILS_REST,
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.stateExit },
      },
      {
        // Thumbs glide smoothly along rails on hover and shift cleanly when active.
        mode: "morph",
        rest: SLIDERS_THUMBS_REST,
        active: SLIDERS_THUMBS_ACTIVE,
        states: {
          rest: SLIDERS_THUMBS_REST,
          hover: SLIDERS_THUMBS_HOVER,
          active: SLIDERS_THUMBS_ACTIVE,
          activeHover: SLIDERS_THUMBS_ACTIVE_HOVER,
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.stateExit },
      },
    ],
  },

  "batch-fold": {
    kind: "state",
    samples: 44,
    layers: [
      {
        mode: "morph",
        rest: BATCH_LINES_REST,
        active: BATCH_LINES_ACTIVE,
        states: {
          rest: BATCH_LINES_REST,
          hover: BATCH_LINES_HOVER,
          active: BATCH_LINES_ACTIVE,
          activeHover: BATCH_LINES_ACTIVE_HOVER,
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.stateExit },
      },
      {
        mode: "morph",
        rest: BATCH_CHECKS_REST,
        active: BATCH_CHECKS_ACTIVE,
        states: {
          rest: BATCH_CHECKS_REST,
          hover: BATCH_CHECKS_HOVER,
          active: BATCH_CHECKS_ACTIVE,
          activeHover: BATCH_CHECKS_ACTIVE_HOVER,
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.stateExit },
      },
    ],
  },

  "chevron-right": {
    kind: "state",
    samples: 28,
    layers: [
      {
        mode: "morph",
        rest: "M9 18L15 12L9 6",
        active: "M6 9L12 15L18 9",
        states: {
          rest: "M9 18L15 12L9 6",
          hover: "M10.4 18L16.4 12L10.4 6",
          active: "M6 9L12 15L18 9",
          activeHover: "M6 10.2L12 16.2L18 10.2",
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.stateExit },
      },
    ],
  },

  ellipsis: {
    kind: "expand",
    samples: 24,
    layers: [
      {
        // 3 dots: wave arch on hover, and exact 90deg circular orbit into ellipsis-vertical when menu expanded!
        mode: "pivot",
        rest: `${CIRCLE(5, 12, 1)} ${CIRCLE(12, 12, 1)} ${CIRCLE(19, 12, 1)}`,
        states: {
          rest: `${CIRCLE(5, 12, 1)} ${CIRCLE(12, 12, 1)} ${CIRCLE(19, 12, 1)}`,
          hover: `${CIRCLE(4.2, 12.5, 1.1)} ${CIRCLE(12, 10.4, 1.15)} ${CIRCLE(19.8, 12.5, 1.1)}`,
          active: `${CIRCLE(5, 12, 1)} ${CIRCLE(12, 12, 1)} ${CIRCLE(19, 12, 1)}`,
          activeHover: `${CIRCLE(4.4, 12, 1.1)} ${CIRCLE(12, 12, 1.15)} ${CIRCLE(19.6, 12, 1.1)}`,
        },
        pivot: {
          cx: 12,
          cy: 12,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: 0, dx: 0, dy: 0 },
            active: { deg: 90, dx: 0, dy: 0 },
            activeHover: { deg: 90, dx: 0, dy: 0 },
          },
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  "messages-square": {
    kind: "expand",
    samples: 48,
    layers: [
      {
        mode: "morph",
        rest: "M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1",
        states: {
          rest: "M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1",
          hover:
            "M15.2 8.5a2 2 0 0 1-2 2H6.4l-4 3.4V3.5a2 2 0 0 1 2-2h8.8a2 2 0 0 1 2 2z M18.2 9.6H20a2 2 0 0 1 2 2v10.8l-3.8-3.7h-6.4a2 2 0 0 1-2-2v-1.3",
          active:
            "M15.5 8.8a2 2 0 0 1-2 2H6.4l-4 3.2V3.4a2 2 0 0 1 2-2h9.1a2 2 0 0 1 2 2z M18 9.8H20a2 2 0 0 1 2 2v10.6l-3.8-3.6h-6.4a2 2 0 0 1-2-2v-1.2",
          activeHover:
            "M15.8 8.6a2 2 0 0 1-2 2H6.4l-4 3.2V3.2a2 2 0 0 1 2-2h9.4a2 2 0 0 1 2 2z M18 10H20.2a2 2 0 0 1 2 2v10.6l-3.8-3.6h-6.6a2 2 0 0 1-2-2v-1.2",
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        // Live chat text lines emerging inside the front bubble!
        mode: "morph",
        emptyAtRest: true,
        rest: "M5.8 5.1H5.9 M5.8 7.7H5.9",
        states: {
          rest: "M5.8 5.1H5.9 M5.8 7.7H5.9",
          hover: "M5.8 5.1H11.8 M5.8 7.7H9.6",
          active: "M5.8 5.1H12.2 M5.8 7.7H10.2",
          activeHover: "M5.8 5.1H12.5 M5.8 7.7H10.6",
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  pencil: {
    kind: "hover",
    samples: 48,
    layers: [
      {
        mode: "morph",
        rest: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z m15 5 4 4",
        states: {
          rest: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z M15 5L19 9",
          hover: buildRenamePencilPath(3.2, -0.1, -6, 0.92),
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        // Morphs pencil -> pencil-line: crisp underline emerges directly behind the moving nib!
        mode: "morph",
        emptyAtRest: true,
        rest: "M2.6 21.3H2.7",
        states: {
          rest: "M2.6 21.3H2.7",
          hover: "M2.6 21.3H9.2",
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  copy: {
    kind: "hover",
    samples: 44,
    layers: [
      {
        // Back sheet lifts slightly up-left.
        mode: "morph",
        rest: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2",
        states: {
          rest: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2",
          hover: "M3.2 15c-1.1 0-2-.9-2-2V3.2c0-1.1.9-2 2-2h9.8c1.1 0 2 .9 2 2",
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        // Front copy peels smoothly down-right with a subtle 4deg card fan tilt!
        mode: "pivot",
        rest: ROUND_RECT(8, 8, 14, 14, 2),
        states: {
          rest: ROUND_RECT(8, 8, 14, 14, 2),
          hover: ROUND_RECT(8.8, 8.8, 14, 14, 2),
        },
        pivot: {
          cx: 15,
          cy: 15,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: 4.5, dx: 0.5, dy: 0.5 },
          },
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  archive: {
    kind: "hover",
    samples: 40,
    layers: [
      {
        // Box lid lifts cleanly with gentle inviting tilt.
        mode: "pivot",
        rest: ROUND_RECT(2, 3, 20, 5, 1),
        states: {
          rest: ROUND_RECT(2, 3, 20, 5, 1),
          hover: ROUND_RECT(2, 3, 20, 5, 1),
        },
        pivot: {
          cx: 4,
          cy: 6,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: -5, dx: 0, dy: -1.3 },
          },
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        // Box body stays grounded; handle slot gently widens & dips as lid opens (zero messy blob).
        mode: "morph",
        rest: "M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8 M10 12H14",
        states: {
          rest: "M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8 M10 12H14",
          hover: "M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8 M9.2 13.4H14.8",
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        // Subtle inner filing line emerges cleanly below the raised lid.
        mode: "morph",
        emptyAtRest: true,
        rest: "M8 10.2H8.1",
        states: {
          rest: "M8 10.2H8.1",
          hover: "M8 10.2H16",
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  "archive-restore": {
    kind: "hover",
    samples: 40,
    layers: [
      {
        // Lid lifts to make clearance for the emerging arrow.
        mode: "pivot",
        rest: ROUND_RECT(2, 3, 20, 5, 1),
        states: {
          rest: ROUND_RECT(2, 3, 20, 5, 1),
          hover: ROUND_RECT(2, 3, 20, 5, 1),
        },
        pivot: {
          cx: 20,
          cy: 6,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: 5, dx: 0, dy: -1.4 },
          },
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        // Box sides stay grounded; upward arrow rises crisply out of the archive!
        mode: "morph",
        rest: "M4 8v11a2 2 0 0 0 2 2h2 M20 8v11a2 2 0 0 1-2 2h-2 M9 15L12 12L15 15 M12 12V21",
        states: {
          rest: "M4 8v11a2 2 0 0 0 2 2h2 M20 8v11a2 2 0 0 1-2 2h-2 M9 15L12 12L15 15 M12 12V21",
          hover: "M4 8v11a2 2 0 0 0 2 2h2 M20 8v11a2 2 0 0 1-2 2h-2 M8.4 12.6L12 9L15.6 12.6 M12 9.2V19.6",
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  "git-branch": {
    kind: "hover",
    samples: 44,
    layers: [
      {
        // Grounded trunk + bottom commit node.
        mode: "morph",
        rest: `M6 3V15 ${CIRCLE(6, 18, 3)}`,
        states: {
          rest: `M6 3V15 ${CIRCLE(6, 18, 3)}`,
          hover: `M6 2.5V15 ${CIRCLE(6, 18, 3)}`,
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        // Branch node blooms smoothly outward-upward while fork curve stays welded seamlessly!
        mode: "morph",
        rest: `${CIRCLE(18, 6, 3)} M18 9a9 9 0 0 1-9 9`,
        states: {
          rest: `${CIRCLE(18, 6, 3)} M18 9a9 9 0 0 1-9 9`,
          hover: `${CIRCLE(19, 5.2, 3.25)} M19 8.45C19 14.2 14.8 18 9 18`,
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  "trash-2": {
    kind: "hover",
    samples: 40,
    layers: [
      {
        // Can body + inner flutes give subtle organic counterweight lean.
        mode: "pivot",
        rest: "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6 M10 11V17 M14 11V17",
        states: {
          rest: "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6 M10 11V17 M14 11V17",
          hover: "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6 M10 11V17 M14 11V17",
        },
        pivot: {
          cx: 12,
          cy: 21,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: 2.2, dx: 0, dy: 0 },
          },
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        // Lid bar + top handle swing rigidly together around exact left hinge (4, 6)!
        mode: "pivot",
        rest: "M3 6H21 M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2",
        states: {
          rest: "M3 6H21 M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2",
          hover: "M3 6H21 M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2",
        },
        pivot: {
          cx: 4.5,
          cy: 6,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: -22, dx: -0.2, dy: -0.9 },
          },
        },
        springs: { enter: SPRING_PROFILES.snapDock, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  plus: {
    kind: "hover",
    samples: 20,
    layers: [
      {
        mode: "pivot",
        rest: "M5 12H19 M12 5V19",
        states: {
          rest: "M5 12H19 M12 5V19",
          hover: "M4.2 12H19.8 M12 4.2V19.8",
        },
        pivot: {
          cx: 12,
          cy: 12,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: 90, dx: 0, dy: 0 },
          },
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  x: {
    kind: "hover",
    samples: 20,
    layers: [
      {
        mode: "pivot",
        rest: "M18 6L6 18 M6 6L18 18",
        states: {
          rest: "M18 6L6 18 M6 6L18 18",
          hover: "M18 6L6 18 M6 6L18 18",
        },
        pivot: {
          cx: 12,
          cy: 12,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: 90, dx: 0, dy: 0 },
          },
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  history: {
    kind: "hover",
    samples: 44,
    layers: [
      {
        mode: "pivot",
        rest: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3V8H8",
        states: {
          rest: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3V8H8",
          hover: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3V8H8",
        },
        pivot: {
          cx: 12,
          cy: 12,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: -42, dx: 0, dy: 0 },
          },
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        mode: "pivot",
        rest: "M12 7V12L16 14",
        states: {
          rest: "M12 7V12L16 14",
          hover: "M12 7V12L16 14",
        },
        pivot: {
          cx: 12,
          cy: 12,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: -30, dx: 0, dy: 0 },
          },
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  pin: {
    kind: "toggle",
    samples: 44,
    layers: [
      {
        mode: "pivot",
        rest: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.78l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z",
        states: {
          rest: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.78l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z",
          hover: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.78l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z",
          active: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.78l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z",
          activeHover: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.78l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z",
        },
        pivot: {
          cx: 12,
          cy: 17,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: -14, dx: 0.3, dy: -1.35 },
            active: { deg: 0, dx: 0, dy: 1.1 },
            activeHover: { deg: -8, dx: 0.15, dy: -0.35 },
          },
        },
        springs: { enter: SPRING_PROFILES.snapDock, exit: SPRING_PROFILES.hoverExit },
      },
      {
        mode: "pivot",
        rest: "M12 17V22",
        states: {
          rest: "M12 17V22",
          hover: "M12 17V22",
          active: "M12 17V20.9",
          activeHover: "M12 17V21.6",
        },
        pivot: {
          cx: 12,
          cy: 17,
          states: {
            rest: { deg: 0, dx: 0, dy: 0 },
            hover: { deg: -14, dx: 0.3, dy: -1.35 },
            active: { deg: 0, dx: 0, dy: 1.1 },
            activeHover: { deg: -8, dx: 0.15, dy: -0.35 },
          },
        },
        springs: { enter: SPRING_PROFILES.snapDock, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },

  density: {
    kind: "density",
    samples: 32,
    layers: [
      {
        mode: "morph",
        rest: "M4 6.4H20",
        states: {
          rest: "M4 6.4H20",
          normal: "M4 6.4H20",
          normalHover: "M4 5.5H20.6",
          compact: "M4 8.2H20",
          compactHover: "M4 7.5H20.6",
          comfortable: "M4 4.8H20",
          comfortableHover: "M4 4.0H20.6",
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.stateExit },
      },
      {
        mode: "morph",
        rest: "M4 12H16.2",
        states: {
          rest: "M4 12H16.2",
          normal: "M4 12H16.2",
          normalHover: "M4 12H17.6",
          compact: "M4 12H16.2",
          compactHover: "M4 12H17.6",
          comfortable: "M4 12H16.2",
          comfortableHover: "M4 12H17.6",
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.stateExit },
      },
      {
        mode: "morph",
        rest: "M4 17.6H18.4",
        states: {
          rest: "M4 17.6H18.4",
          normal: "M4 17.6H18.4",
          normalHover: "M4 18.5H19.4",
          compact: "M4 15.8H18.4",
          compactHover: "M4 16.5H19.4",
          comfortable: "M4 19.2H18.4",
          comfortableHover: "M4 20.0H19.4",
        },
        springs: { enter: SPRING_PROFILES.stateEnter, exit: SPRING_PROFILES.stateExit },
      },
    ],
  },

  "grip-vertical": {
    kind: "hover",
    samples: 36,
    layers: [
      {
        mode: "morph",
        rest: `${CIRCLE(9, 5, 1)} ${CIRCLE(9, 12, 1)} ${CIRCLE(9, 19, 1)}`,
        states: {
          rest: `${CIRCLE(9, 5, 1)} ${CIRCLE(9, 12, 1)} ${CIRCLE(9, 19, 1)}`,
          hover: `${CIRCLE(8.2, 4.4, 1.1)} ${CIRCLE(8.2, 12, 1.1)} ${CIRCLE(8.2, 19.6, 1.1)}`,
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
      {
        mode: "morph",
        rest: `${CIRCLE(15, 5, 1)} ${CIRCLE(15, 12, 1)} ${CIRCLE(15, 19, 1)}`,
        states: {
          rest: `${CIRCLE(15, 5, 1)} ${CIRCLE(15, 12, 1)} ${CIRCLE(15, 19, 1)}`,
          hover: `${CIRCLE(15.8, 4.4, 1.1)} ${CIRCLE(15.8, 12, 1.1)} ${CIRCLE(15.8, 19.6, 1.1)}`,
        },
        springs: { enter: SPRING_PROFILES.hoverEnter, exit: SPRING_PROFILES.hoverExit },
      },
    ],
  },
});
}

export const ICON_CATALOG = buildIconCatalog();

export function listMorphIconIds() {
  return Object.keys(ICON_CATALOG);
}
