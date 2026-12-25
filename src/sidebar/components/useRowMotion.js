export function useRowMotion({
  React,
  listRef,
  env,
  doc,
  layoutKey,
  view,
  folds,
  collapsed,
  railOnly,
  density,
  selectMode,
  searchTerm,
  renamingId,
  dragStateRef,
  motionScale,
  rowAnimationsRef,
  layoutRef,
  clearEntryTimers,
  groups,
  cse,
  planSidebarMotion,
  sampleTrackOffset,
  readStyle,
  cssCompute,
  entryTokensRef,
  entryTimersRef,
  selectionRef,
  cancelSelectionSlide,
  animateSidebar,
  loadingSessions,
}) {
  React.useEffect(() => {
    const list = listRef.current;
    if (!list || typeof env.IntersectionObserver != "function" || typeof env.ResizeObserver != "function")
      return;
    const visibleTitles = new Set(),
      updateOverflow = (entries) => {
        const updates = [];
        for (const title of entries)
          title.isConnected &&
            visibleTitles.has(title) &&
            updates.push([title, title.scrollWidth > title.clientWidth + 1]);
        for (let index = 0; index < updates.length; index++)
          updates[index][0].toggleAttribute("data-csb-overflow", updates[index][1]);
      },
      resizeObserver = new env.ResizeObserver((entries) => {
        const updates = [];
        for (let index = 0; index < entries.length; index++) updates.push(entries[index].target);
        updateOverflow(updates);
      }),
      intersectionObserver = new env.IntersectionObserver(
        (entries) => {
          const enteringTitles = [],
            rowVisibility = [];
          for (let index = 0; index < entries.length; index++) {
            const entry = entries[index],
              row = entry.target.closest("[data-csb-row]");
            row && rowVisibility.push([row, !entry.isIntersecting]);
            entry.isIntersecting
              ? (visibleTitles.add(entry.target),
                resizeObserver.observe(entry.target),
                enteringTitles.push(entry.target))
              : (visibleTitles.delete(entry.target), resizeObserver.unobserve(entry.target));
          }
          const overflowChanges = [];
          for (let index = 0; index < enteringTitles.length; index++) {
            const title = enteringTitles[index];
            title.isConnected && overflowChanges.push([title, title.scrollWidth > title.clientWidth + 1]);
          }
          for (let index = 0; index < rowVisibility.length; index++)
            rowVisibility[index][0].toggleAttribute("data-csb-offscreen", rowVisibility[index][1]);
          for (let index = 0; index < overflowChanges.length; index++)
            overflowChanges[index][0].toggleAttribute("data-csb-overflow", overflowChanges[index][1]);
        },
        {
          root: list,
        },
      );
    for (const lt of list.querySelectorAll(".csb-row-title")) intersectionObserver.observe(lt);
    const Ve = () => updateOverflow(visibleTitles);
    return (
      doc.fonts?.addEventListener?.("loadingdone", Ve),
      () => {
        intersectionObserver.disconnect();
        resizeObserver.disconnect();
        doc.fonts?.removeEventListener?.("loadingdone", Ve);
        for (const lt of list.querySelectorAll("[data-csb-offscreen]"))
          lt.removeAttribute("data-csb-offscreen");
      }
    );
  }, [layoutKey, view, folds, collapsed, railOnly, density, selectMode, searchTerm, renamingId]);
  React.useLayoutEffect(() => {
    const list = listRef.current;
    if (dragStateRef.current) return;
    const scale = motionScale();
    if (!list || list.children.length > 250 || !scale) {
      for (const node of rowAnimationsRef.current.values()) node.cancel();
      rowAnimationsRef.current.clear();
      layoutRef.current = null;
      clearEntryTimers();
      return;
    }
    const motionKey = (node) =>
        node.getAttribute("data-csb-motion-key") ||
        (node.hasAttribute("data-csb-row") ? "row:" + node.getAttribute("data-csb-row") : null),
      previous = layoutRef.current;
    if (
      previous &&
      previous.container === list &&
      previous.layoutKey === layoutKey &&
      previous.folds === folds &&
      previous.selectMode === selectMode &&
      previous.density === density &&
      previous.renameId === renamingId
    )
      return;
    if (previous === null || previous.container !== list) {
      for (const ge of rowAnimationsRef.current.values()) ge.cancel();
      rowAnimationsRef.current.clear();
      clearEntryTimers();
      layoutRef.current = {
        container: list,
        groups,
        layoutKey,
        folds,
        selectMode,
        density,
        renameId: renamingId,
        tops: new Map(Array.from(list.children, (ge) => [motionKey(ge), ge.offsetTop]).filter(([ge]) => ge)),
      };
      return;
    }
    const expandedGroup = [...previous.folds].some((ge) => !folds.has(ge));
    previous.groups = groups;
    previous.layoutKey = layoutKey;
    previous.folds = folds;
    previous.selectMode = selectMode;
    previous.density = density;
    previous.renameId = renamingId;
    const tops = previous.tops,
      liveKeys = new Set(),
      movedRows = [],
      addedRows = [];
    for (const ge of list.children) {
      const key = motionKey(ge);
      if (!key) continue;
      liveKeys.add(key);
      const offsetTop = ge.offsetTop,
        previousTop = tops.get(key);
      tops.set(key, offsetTop);
      previousTop === undefined
        ? ge.hasAttribute("data-csb-row") && addedRows.push(ge)
        : previousTop !== offsetTop && movedRows.push([ge, previousTop - offsetTop]);
    }
    const plan = cse.geometry.measure((ge) =>
        planSidebarMotion(
          list,
          addedRows,
          movedRows,
          expandedGroup,
          (xt) => rowAnimationsRef.current.get(xt),
          (xt) => {
            const jt = rowAnimationsRef.current.get(xt),
              na = jt ? sampleTrackOffset(jt, xt, "translate") : null;
            return na ? na[1] : parseFloat(String(readStyle(xt).translate || "").split(" ")[1]) || 0;
          },
          ge,
          true,
        ),
      ),
      duration = 260 * scale,
      easing =
        plan.moves.length && duration > 0
          ? cssCompute
            ? cssCompute.customProperty("--e-out", "ease-out")
            : readStyle(doc.documentElement).getPropertyValue("--e-out").trim() || "ease-out"
          : "ease-out";
    if (duration > 0)
      for (const move of plan.moves)
        ((move.track = cse.motion.retargetTrack(
          move.item,
          move.active,
          [0, move.from],
          duration,
          80,
          easing,
          "translate",
          "sidebar-flip",
        )),
          (move.hint = move.active ? cse.motion.layerHint(move.item, "translate", move.area) : 0));
    const entering = plan.entering;
    if (entering.length) {
      const token = {};
      for (const row of entering)
        (entryTokensRef.current.set(row, token), row.setAttribute("data-csb-enter-row", ""));
      const timerId = setTimeout(() => {
        for (const row of entering)
          entryTokensRef.current.get(row) === token &&
            (row.removeAttribute("data-csb-enter-row"), entryTokensRef.current.delete(row));
        entryTimersRef.current.delete(timerId);
      }, 420);
      entryTimersRef.current.set(timerId, {
        items: entering,
        token,
      });
    }
    for (const ge of tops.keys()) liveKeys.has(ge) || tops.delete(ge);
    for (const [ge, xt] of rowAnimationsRef.current)
      ge.parentElement !== list && (xt.cancel(), rowAnimationsRef.current.delete(ge));
    for (const { item, active } of plan.offscreen) (active?.cancel(), rowAnimationsRef.current.delete(item));
    if (plan.moves.length > 0 && selectionRef.current.animation) {
      for (let index = 0; index < plan.moves.length; index++)
        if (plan.moves[index].item.getAttribute("data-csb-row") === selectionRef.current.id) {
          cancelSelectionSlide();
          break;
        }
    }
    if (duration > 0)
      for (const { item, active, track, hint } of plan.moves) {
        if (typeof item.animate != "function" || !cse.motion.allowDecoration(active)) {
          active?.cancel();
          rowAnimationsRef.current.delete(item);
          continue;
        }
        let Jn;
        try {
          cse.enabled() || active?.cancel();
          Jn = animateSidebar("sidebar-flip", item, track.frames, {
            id: "claude-row-reorder",
            ...track.timing,
            cseLayerArea: hint,
          });
          active && active.playState !== "idle" && active.playState !== "finished" && active.cancel();
        } catch {
          active?.cancel();
          rowAnimationsRef.current.delete(item);
          continue;
        }
        rowAnimationsRef.current.set(item, Jn);
        const ls = () => {
          rowAnimationsRef.current.get(item) === Jn && rowAnimationsRef.current.delete(item);
        };
        Jn.finished.then(ls, ls);
      }
  }, [layoutKey, folds, selectMode, density, railOnly, loadingSessions, renamingId]);
}
