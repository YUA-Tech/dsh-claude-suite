// Optional, scene-specific probes. Only run when requested in Motion Studio.
export const hostAnchors = [
  ["Home", "首页", ['[class*="_composerHero"]','[class*="titleGroup"]','[data-composer-placeholder]']],
  ["Composer", "输入卡", ["[data-composer-card]","[data-composer-input]",'[id$="-menu"][style*="--dsh-model-anchor"]']],
  ["Conversation", "对话", ["[data-conversation-session]","[data-conversation-scroll]","[data-conversation-content]","[data-chat-flow]","[data-chat-turn-spacer]","[data-chat-following-tail]","[data-chat-flow-kind]",'[data-chat-flow-kind="assistant-step"]',"[data-chat-group-part]","[data-chat-flow-key]","[data-chat-node-key]","[data-chat-history]","[data-chat-turn]","[data-code-block-banner]"]],
  ["Running", "执行中", ["[data-chat-running]","[data-streaming]","[data-step-process]","[data-step-process-content]","[data-step-process-icon]","[data-process-activity]","[data-turn-process-member]"]],
  ["Layout", "布局", ['[class*="_sidebarCol"]',"[data-sidebar-drawer]","[data-sidebar-collapsed]","[data-dockkit-pane]","[data-dockkit-pane-active]","[data-rightbar-col]","[data-rightbar-collapsed]","[data-windows-titlebar]"]],
  ["Prompts", "确认与权限", ["[data-interaction-prompt]", "[data-permission-prompt]", "[data-approval-card]", "[data-approval-key]", "[data-question-key]", "[data-plan-review-key]", "[data-action-card]"]],
  ["Panels", "面板与导航", ["[data-global-panel]", "[data-plugin-panel]", "[data-market-detail]", "[data-connector-page]", "[data-custom-server-page]", "[data-guide-page]", "[data-desktop-onboarding]", "[data-conversation-tabs]", "[data-sidebar-toggle]", "[data-sidebar-opener]", '[class*="_headerUtilities"]']],
  ["Motion", "动效与拖动", ["[data-chat-motion]", "[data-dragging]"]],
  ["Menus", "菜单", ["[data-shortcut-modal]","[data-trigger-menu]","[data-context-menu]","[data-anchor-side]"]],
];

export function inspectHostAnchors(doc) {
  return hostAnchors.map(([en, zh, selectors]) => ({
    en, zh,
    rows: selectors.map(selector => {
      try { return {selector, state: doc.querySelector(selector) ? "✓" : "–"}; }
      catch { return {selector, state: "!"}; }
    }),
  }));
}
