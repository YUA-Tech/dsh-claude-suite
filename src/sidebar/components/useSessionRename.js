export function useSessionRename({
  renamePendingRef,
  dragIdRef,
  cancelDrag,
  setMenuSession,
  setRename,
  nextFrame,
  listRef,
  doc,
  sidebarRef,
  revealSidebarRow,
  rename,
  getSessions,
  setNotice,
  translate,
  mountedRef,
  renameInputRef,
  React,
}) {
  // A request may finish after focus left the sidebar. Never steal it back.
  const ownsFocus = () =>
    !doc.activeElement || doc.activeElement === doc.body || sidebarRef.current?.contains(doc.activeElement);

  function beginRename(row) {
    if (renamePendingRef.current) return;
    if (dragIdRef.current) cancelDrag();
    setMenuSession(null);
    setRename({ id: row.id, original: row.title, value: row.title, busy: false, error: null });
  }

  function focusRow(id, selector = '.csb-row-text[role="button"]') {
    nextFrame(() => {
      const list = listRef.current;
      if (!list || !ownsFocus()) return;
      for (const row of list.querySelectorAll("[data-csb-row]")) {
        if (row.getAttribute("data-csb-row") !== id) continue;
        const control = row.querySelector(selector);
        if (control) {
          control.focus({ preventScroll: true });
          revealSidebarRow(list, row);
        }
        break;
      }
    });
  }

  function cancelRename(restoreFocus = false) {
    if (renamePendingRef.current || rename?.busy) return;
    setRename(null);
    if (restoreFocus && rename?.id) focusRow(rename.id);
  }

  async function submitRename() {
    if (!rename || rename.busy || renamePendingRef.current) return;
    const { id } = rename;
    const title = rename.value.trim();
    if (!title) return cancelRename(true);
    const sessions = getSessions();
    const update = (patch) =>
      setRename((current) => (current?.id !== id ? current : patch ? { ...current, ...patch } : null));
    if (typeof sessions?.using !== "function") {
      update({ busy: false, error: "unavailable" });
      setNotice(translate("actionFailed"));
      return;
    }
    renamePendingRef.current = true;
    update({ busy: true, error: null });
    try {
      await sessions.using(id, { source: "workspaceOperation" }, async (handle) => {
        await handle.ready;
        if (mountedRef.current) await handle.binding.session.rename(title);
      });
      if (!mountedRef.current) return;
      update(null);
      if (ownsFocus()) focusRow(id);
    } catch (error) {
      console.warn("[claude-suite] session rename failed:", error);
      if (!mountedRef.current) return;
      if (ownsFocus()) {
        update({ busy: false, error: "failed" });
        nextFrame(() => renameInputRef.current?.focus());
      } else update(null);
      setNotice(translate("actionFailed"));
    } finally {
      renamePendingRef.current = false;
    }
  }

  React.useEffect(() => {
    if (!rename || !renameInputRef.current) return;
    renameInputRef.current.focus();
    renameInputRef.current.select();
  }, [rename?.id]);
  return {
    beginRename_private: beginRename,
    focusRow_private: focusRow,
    cancelRename_private: cancelRename,
    submitRename_private: submitRename,
  };
}
