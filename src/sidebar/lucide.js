// Canonical resting SVG paths from lucide-icons/lucide 0.468.0 (ISC / MIT, see NOTICE.md).
// Each entry maps to the exact layer count driven by src/engine/morphRuntime.js so first paint
// renders crisp Lucide artwork while runtime Morphicons seamlessly takes over every <path>.

const DOT = (cx, cy) =>
  `M${cx + 1} ${cy}A1 1 0 1 0 ${cx - 1} ${cy}A1 1 0 1 0 ${cx + 1} ${cy}Z`;

const FOLDER_BACK_CLOSED =
  "M4 20a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v2";
const FOLDER_FRONT_CLOSED = "M4 20H20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2H11.8";
const FOLDER_BACK_OPEN =
  "M4 20a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2";
const FOLDER_FRONT_OPEN =
  "M4 20H18.45a2 2 0 0 0 1.95-1.5l1.54-6A2 2 0 0 0 20 10H9.24a2 2 0 0 0-1.74 1.1L6 14";

export const glyphs = Object.freeze({
  blocks: [
    "M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3",
    "M15 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z",
  ],
  "chevron-right": ["M9 18L15 12L9 6"],
  "clock-3": [
    "M22 12A10 10 0 1 0 2 12A10 10 0 1 0 22 12Z",
    "M12 12L12 6",
    "M12 12L16.5 12",
  ],
  ellipsis: [`${DOT(5, 12)} ${DOT(12, 12)} ${DOT(19, 12)}`],
  folder: [
    "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
  ],
  "folder-plus": [
    "M12.2 19H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.66.88L11.6 6.4a1.5 1.5 0 0 0 1.25.6H19a2 2 0 0 1 2 2V11.8",
    "M17.8 14.2V20.2 M14.8 17.2H20.8",
  ],
  history: [
    "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3V8H8",
    "M12 7V12L16 14",
  ],
  "messages-square": [
    "M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1",
    "",
  ],
  plus: ["M5 12H19 M12 5V19"],
  search: [
    "M19 11A8 8 0 1 0 3 11A8 8 0 1 0 19 11Z M16.657 16.657L21 21",
    "",
  ],
  "square-pen": [
    "M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7",
    "M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z",
    "",
  ],
  "trash-2": [
    "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6 M10 11V17 M14 11V17",
    "M3 6H21 M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2",
  ],
  x: ["M18 6L6 18 M6 6L18 18"],
  pencil: [
    "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z M15 5L19 9",
    "",
  ],
  copy: [
    "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2",
    "M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z",
  ],
  archive: [
    "M3 3h18a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z",
    "M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8 M10 12H14",
    "",
  ],
  "archive-restore": [
    "M3 3h18a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z",
    "M4 8v11a2 2 0 0 0 2 2h2 M20 8v11a2 2 0 0 1-2 2h-2 M9 15L12 12L15 15 M12 12V21",
  ],
  "git-branch": [
    "M6 3V15 M9 18A3 3 0 1 0 3 18A3 3 0 1 0 9 18Z",
    "M21 6A3 3 0 1 0 15 6A3 3 0 1 0 21 6Z M18 9a9 9 0 0 1-9 9",
  ],
  pin: [
    "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.78l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z",
    "M12 17V22",
  ],
  "grip-vertical": [
    `${DOT(9, 5)} ${DOT(9, 12)} ${DOT(9, 19)}`,
    `${DOT(15, 5)} ${DOT(15, 12)} ${DOT(15, 19)}`,
  ],
});

export const stateGlyphs = Object.freeze({
  "folder-fold": Object.freeze({
    rest: [FOLDER_BACK_CLOSED, FOLDER_FRONT_CLOSED],
    active: [FOLDER_BACK_OPEN, FOLDER_FRONT_OPEN],
  }),
  "batch-fold": Object.freeze({
    rest: [
      "M12.5 7.5H21 M12.5 16.5H21",
      "M3 7.3L5.2 9.5L8.8 5.5 M3 16.3L5.2 18.5L8.8 14.5",
    ],
    active: [
      "M13.5 7.5H20.5 M13.5 16.5H20.5",
      "M2.6 7.4L5.6 10.4L10.4 5.2 M2.6 16.4L5.6 19.4L10.4 14.2",
    ],
  }),
  "view-options": Object.freeze({
    rest: [
      "M3 5.5H21 M3 12H21 M3 18.5H21",
      "M8.5 3V8 M16 9.5V14.5 M10.5 16V21",
    ],
    active: [
      "M3 5.5H21 M3 12H21 M3 18.5H21",
      "M15.5 2.7V8.3 M8.5 9.2V14.8 M15.5 15.7V21.3",
    ],
  }),
  "chevron-right": Object.freeze({
    rest: ["M9 18L15 12L9 6"],
    active: ["M6 9L12 15L18 9"],
  }),
  density: Object.freeze({
    compact: ["M4 8.2H20", "M4 12H16.2", "M4 15.8H18.4"],
    normal: ["M4 6.4H20", "M4 12H16.2", "M4 17.6H18.4"],
    comfortable: ["M4 4.8H20", "M4 12H16.2", "M4 19.2H18.4"],
  }),
});
