// DSH puts the flow and the turn spacer under one list. The parent owns
// followingTail even while that attribute is absent (the reader scrolled up).
// Do not let two controllers write scrollTop on the same viewport.
export function createChatViewport() {
  const views = new WeakMap();
  function valid(scroll, view) {
    return (
      view?.root.isConnected &&
      view.flow.parentElement === view.list &&
      view.flow.hasAttribute("data-chat-flow") &&
      !view.flow.hasAttribute("data-step-process-content") &&
      view.list.parentElement === view.root &&
      view.spacer.parentElement === view.list &&
      view.spacer.hasAttribute("data-chat-turn-spacer") &&
      view.flow.closest("[data-conversation-scroll]") === scroll
    );
  }
  function resolve(scroll) {
    if (!scroll) return;
    const previous = views.get(scroll);
    if (valid(scroll, previous)) return previous;
    const flow = scroll.querySelector?.("[data-chat-flow]");
    const list = flow?.parentElement,
      root = list?.parentElement;
    const spacer = list?.lastElementChild;
    if (
      !root ||
      !spacer?.hasAttribute("data-chat-turn-spacer") ||
      flow.closest("[data-conversation-scroll]") !== scroll ||
      flow.hasAttribute("data-step-process-content")
    ) {
      views.delete(scroll);
      return;
    }
    const view = { root, list, flow, spacer };
    views.set(scroll, view);
    return view;
  }
  return {
    resolve,
    current(scroll) {
      const view = views.get(scroll);
      if (valid(scroll, view)) return view.root;
    },
  };
}
