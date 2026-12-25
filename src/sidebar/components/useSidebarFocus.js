export function useSidebarFocus({
  React,
  collapsed,
  railOnly,
  loadingSessions,
  activeSessionId,
  revealedSessionRef,
  listRef,
  revealSidebarRow,
  recordScroll,
  scrollKey,
  actions,
  drawer,
  focusRequest,
  setFocusRequest,
  nextFrame,
  doc,
  expandButtonRef,
  collapseButtonRef,
  pendingSearch,
  setSearchOpen,
  searchRef,
  setPendingSearch,
}) {
  React.useEffect(() => {
    if (
      collapsed ||
      railOnly ||
      loadingSessions ||
      activeSessionId === null ||
      revealedSessionRef.current === activeSessionId
    )
      return;
    const list = listRef.current;
    if (!list) return;
    let activeRow = null;
    for (const row of list.children)
      if (row.getAttribute("data-csb-row") === activeSessionId) {
        activeRow = row;
        break;
      }
    activeRow &&
      (revealSidebarRow(list, activeRow), (revealedSessionRef.current = activeSessionId), recordScroll());
  }, [activeSessionId, collapsed, railOnly, loadingSessions, scrollKey]);
  React.useEffect(
    () => (
      actions.setSidebarFace(collapsed ? (drawer ? "drawer" : "rail") : "expanded"),
      () => {
        actions.setSidebarFace("expanded");
      }
    ),
    [collapsed, drawer, actions],
  );
  React.useEffect(() => {
    if (focusRequest !== null) {
      if (focusRequest === "after-collapse" && !collapsed) {
        const timerId = setTimeout(() => setFocusRequest(null), 500);
        return () => clearTimeout(timerId);
      }
      if (focusRequest === "after-expand" && collapsed) {
        const timerId = setTimeout(() => setFocusRequest(null), 500);
        return () => clearTimeout(timerId);
      }
      focusRequest === "after-collapse" &&
        collapsed &&
        (drawer
          ? nextFrame(() =>
              doc.querySelector("[data-csb-drawer-toggle]")?.focus({
                preventScroll: true,
              }),
            )
          : expandButtonRef.current?.focus({
              preventScroll: true,
            }));
      focusRequest === "after-expand" &&
        !collapsed &&
        collapseButtonRef.current &&
        collapseButtonRef.current.focus({ preventScroll: true });
      setFocusRequest(null);
    }
  }, [collapsed, drawer, focusRequest]);
  React.useEffect(() => {
    collapsed ||
      !pendingSearch ||
      (setSearchOpen(true),
      nextFrame(() => {
        searchRef.current?.focus();
      }),
      setPendingSearch(false));
  }, [collapsed, pendingSearch]);
}
