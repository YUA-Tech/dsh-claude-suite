// Feature contracts, kept in a leaf module with no DOM import so a test can
// assert them by import instead of by slicing the entry source. `entry.js`
// imports this object; nothing here touches `window` or `document`.
// The usage card shares the title anchors below, so health never reports a
// headline missing while the card is sitting on it.
const TITLE_ANCHOR_SELECTOR = [
  '[class*="titleGroup"] > span',
  '[class*="titleGroup"] span',
  '[class*="_headline"] :is(h1,h2,[role="heading"])',
  '[data-conversation-scroll] :is(h1,h2,[role="heading"])',
].join(", ");


export const CONTRACTS = {  stream: {
    label: "流式渐显",
    labelEn: "Stream fade",
    anchors: [
      {
        id: "pane",
        selector: '[data-dockkit-pane], [data-slot="main.conversation"]',
      },
      { id: "flow", selector: "[data-chat-flow-kind]", required: false },
    ],
    releaseOnMissing: false,
  },
  sidebar: {
    label: "侧边栏增强",
    labelEn: "Sidebar",
    anchors: [
      {
        id: "rail",
        selector: 'nav.csb, [data-sidebar-drawer], [class*="_sidebarCol"]',
        required: false,
      },
    ],
    releaseOnMissing: false,
  },
  thinking: {
    label: "思考力度矩阵",
    labelEn: "Thinking matrix",
    anchors: [
      {
        id: "owner",
        selector:
          '[data-conversation-session], [data-dockkit-pane], [data-slot="main.conversation"]',
      },
    ],
    releaseOnMissing: false,
  },
  permission: {
    label: "权限光效",
    labelEn: "Permission glow",
    anchors: [
      {
        id: "trigger",
        selector: '[data-slot="conversation.input.permission"]',
      },
      {
        id: "settings",
        selector: '[data-shortcut-modal="settings"]',
        required: false,
      },
    ],
    releaseOnMissing: false,
  },
  usage: {
    label: "用量卡片",
    labelEn: "Usage card",
    anchors: [
      {
        id: "pane",
        selector: '[data-dockkit-pane], [data-slot="main.conversation"]',
      },
      { id: "headline", selector: TITLE_ANCHOR_SELECTOR },
    ],
    releaseOnMissing: false,
  },
};

