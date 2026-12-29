const DRAG_OFFSET = "--csb-drag-shift";
const SHIFT_ATTR = "data-csb-drag-shifting";
const DRAG_ATTR = "data-csb-dragging";
export function useSidebarDrag({
  dragFrameRef,
  env,
  dragStateRef,
  dragIdRef,
  setDropTarget,
  canReorder,
  hideInfo,
  closePreview,
  cancelSelectionSlide,
  listRef,
  groups,
  motionScale,
  rowAnimationsRef,
  lastOf,
  pinDragTarget,
  pinDragShifts,
  cse,
  layoutRef,
  readStyle,
  reorderPin,
  React,
  updateScrollEdges,
  visibleCount,
  railOnly,
  density,
  selectMode,
  scrollStateRef,
  restoreScroll,
  doc,
  scrollKey,
  collapsed,
  loadingSessions,
  buildDragLayoutKey,
  rename,
  folds,
  entryTimersRef,
  entryTokensRef,
  isComposing,
  revealSidebarRow,
}) {
  const clock = cse?.frames?.sidebar ?? env;
  const resetDragPreview = () => {
      dragFrameRef.current !== null &&
        (clock.cancelAnimationFrame?.(dragFrameRef.current), (dragFrameRef.current = null));
      const drag = dragStateRef.current;
      if (drag) {
        for (const item of drag.items)
          (item.node.removeAttribute("data-csb-drag-source"),
            item.row.style.removeProperty(DRAG_OFFSET),
            item.row.removeAttribute(SHIFT_ATTR));
        drag.container.removeAttribute(DRAG_ATTR);
      }
      dragStateRef.current = null;
    },
    cancelDrag = () => {
      resetDragPreview();
      dragIdRef.current = null;
      setDropTarget(null);
    },
    beginDrag = (event, sessionId) => {
      if (!canReorder || !event.dataTransfer) {
        event.preventDefault?.();
        return;
      }
      hideInfo();
      closePreview();
      cancelSelectionSlide();
      resetDragPreview();
      dragIdRef.current = sessionId;
      try {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("application/x-claude-suite-pin", sessionId);
      } catch {
        cancelDrag();
        event.preventDefault?.();
        return;
      }
      const list = listRef.current;
      if (!list) return;
      const pinnedIds = new Set(
        groups.find((node) => node.id === "pinned")?.items.map((node) => node.id) || [],
      );
      if (pinnedIds.size > 180 || !motionScale()) return;
      const items = [];
      for (const node of list.children) {
        const attribute = node.getAttribute("data-csb-row");
        if (!pinnedIds.has(attribute)) continue;
        const row = node.querySelector(".csb-row");
        const height = row && node.offsetHeight;
        row &&
          height > 0 &&
          items.push({
            id: attribute,
            node,
            row,
            top: node.offsetTop,
            height,
          });
      }
      if (items.length !== pinnedIds.size || !items.some((node) => node.id === sessionId)) {
        list.removeAttribute(DRAG_ATTR);
        return;
      }
      const gap = items.length > 1 ? Math.max(0, items[1].top - items[0].top - items[0].height) : 1,
        bounds = list.getBoundingClientRect();
      for (const node of rowAnimationsRef.current.values()) node.cancel();
      rowAnimationsRef.current.clear();
      list.setAttribute(DRAG_ATTR, "");
      dragStateRef.current = {
        container: list,
        rect: bounds,
        items,
        gap,
        clientY: null,
        target: null,
        inside: false,
        lastFrame: null,
      };
      items.find((node) => node.id === sessionId).node.setAttribute("data-csb-drag-source", "");
    },
    scheduleDrag = () => {
      if (dragFrameRef.current !== null) return;
      const drag = dragStateRef.current;
      const read = () => {
        if (!drag || drag !== dragStateRef.current || !drag.inside || drag.container.isConnected === false) return null;
        const bounds = drag.rect ??= drag.container.getBoundingClientRect();
        return {drag, bounds, scrollTop:drag.container.scrollTop,
          maxTop:Math.max(0,drag.container.scrollHeight - drag.container.clientHeight)};
      };
      dragFrameRef.current = (cse?.schedulePipeline
        ? cse.schedulePipeline(read, null, paintDragPreview)
        : clock.requestAnimationFrame(time => paintDragPreview(read(),time))) || null;
    },
    paintDragPreview = (snapshot, frameTime) => {
      dragFrameRef.current = null;
      if (!snapshot || snapshot.drag !== dragStateRef.current) return;
      const {drag, bounds, scrollTop, maxTop} = snapshot;
      if (!drag.inside || !dragIdRef.current || drag.clientY === null) return;
      if (((drag.rect = bounds), drag.clientY < bounds.top - 4 || drag.clientY > bounds.bottom + 4)) return;
      const localY = drag.clientY - bounds.top + scrollTop,
        first = drag.items[0],
        last = lastOf(drag.items);
      if (localY < first.top - 8 || localY > last.top + last.height + 8) {
        for (const shifts of drag.items) shifts.row.style.removeProperty(DRAG_OFFSET);
        drag.target = null;
        setDropTarget((shifts) => (shifts === null ? shifts : null));
        return;
      }
      const target = pinDragTarget(drag.items, dragIdRef.current, localY);
      if (target?.id !== drag.target?.id || target?.after !== drag.target?.after) {
        drag.target = target;
        const shifts = pinDragShifts(drag.items, dragIdRef.current, target, drag.gap),
          scale = motionScale();
        for (const item of drag.items)
          (cse.style.attribute(item.row, SHIFT_ATTR, ""),
            cse.style.property(item.row, DRAG_OFFSET, ((scale && shifts.get(item.id)) || 0) + "px"));
        setDropTarget(target);
      }
      const edgeZone = 26,
        fromTop = drag.clientY - bounds.top,
        fromBottom = bounds.bottom - drag.clientY,
        scrollStep =
          fromTop < edgeZone
            ? -Math.ceil((edgeZone - fromTop) / 3)
            : fromBottom < edgeZone
              ? Math.ceil((edgeZone - fromBottom) / 3)
              : 0,
        elapsed =
          drag.lastFrame === null || !Number.isFinite(frameTime)
            ? 16.67
            : Math.max(0, Math.min(50, frameTime - drag.lastFrame));
      drag.lastFrame = Number.isFinite(frameTime) ? frameTime : null;
      if (scrollStep && (scrollStep > 0 ? scrollTop < maxTop - .5 : scrollTop > .5)) {
        const next = Math.max(0, Math.min(maxTop,scrollTop + Math.sign(scrollStep) *
          Math.max(1,Math.min(10,Math.abs(scrollStep)) * elapsed / 16.67)));
        if (drag.lastTop === scrollTop && drag.lastWrite === next) return;
        drag.lastTop = scrollTop;
        drag.lastWrite = next;
        drag.container.scrollTop = next;
        scheduleDrag();
      }
    },
    dragOver = (event) => {
      if (!canReorder || !dragIdRef.current || !dragStateRef.current) return;
      const drag = dragStateRef.current,
        rect = drag.rect || drag.container.getBoundingClientRect(),
        localY = event.clientY - rect.top + drag.container.scrollTop,
        last = lastOf(drag.items);
      if (localY < drag.items[0].top - 8 || localY > last.top + last.height + 8) {
        dragLeave({
          relatedTarget: null,
        });
        return;
      }
      event.preventDefault();
      event.dataTransfer && (event.dataTransfer.dropEffect = "move");
      drag.clientY = event.clientY;
      drag.inside = true;
      scheduleDrag();
    },
    dropPinned = (event) => {
      if (!canReorder || !dragIdRef.current || !dragStateRef.current) return;
      const drag = dragStateRef.current,
        bounds = drag.container.getBoundingClientRect(),
        localY = event.clientY - bounds.top + drag.container.scrollTop,
        last = lastOf(drag.items);
      if (localY >= drag.items[0].top - 8 && localY <= last.top + last.height + 8) {
        const target = pinDragTarget(drag.items, dragIdRef.current, localY);
        if (target) {
          if (
            (event.preventDefault(), event.stopPropagation(), layoutRef.current?.container === drag.container)
          ) {
            const Matrix = env.DOMMatrixReadOnly || globalThis.DOMMatrixReadOnly;
            for (const item of drag.items) {
              let translateY = 0;
              try {
                const transform = readStyle(item.row).transform;
                transform &&
                  transform !== "none" &&
                  typeof Matrix == "function" &&
                  (translateY = new Matrix(transform).m42 || 0);
              } catch {}
              layoutRef.current.tops.set("row:" + item.id, item.top + translateY);
            }
          }
          reorderPin(dragIdRef.current, target.id, target.after);
        }
      }
      cancelDrag();
    },
    dragLeave = (event) => {
      const drag = dragStateRef.current,
        container = drag?.container || listRef.current;
      if (!(event.relatedTarget && container?.contains(event.relatedTarget))) {
        if (!drag) {
          dragIdRef.current && setDropTarget(null);
          return;
        }
        drag.inside = false;
        drag.target = null;
        drag.lastFrame = null;
        setDropTarget(null);
        dragFrameRef.current !== null &&
          (clock.cancelAnimationFrame?.(dragFrameRef.current), (dragFrameRef.current = null));
        for (const item of drag.items) item.row.style.removeProperty(DRAG_OFFSET);
      }
    };
  const layoutKey = React.useMemo(() => buildDragLayoutKey(groups), [groups]),
    renamingId = rename === null ? null : rename.id;
  // Streaming session summaries replace the row array on every update.
  // ResizeObserver delivers the initial edge measurement after layout,
  // outside React's synchronous commit, and repeats it on real resizes.
  React.useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (typeof env.ResizeObserver !== "function") {
      updateScrollEdges();
      return;
    }
    const onResize = () => {
        if (dragStateRef.current) dragStateRef.current.rect = null;
        !scrollStateRef.current.ready && list.clientHeight > 0 ? restoreScroll() : updateScrollEdges();
      },
      observer = new env.ResizeObserver(onResize);
    return (
      observer.observe(list),
      doc.fonts?.addEventListener?.("loadingdone", updateScrollEdges),
      () => {
        observer.disconnect();
        doc.fonts?.removeEventListener?.("loadingdone", updateScrollEdges);
      }
    );
  }, [layoutKey, visibleCount, folds, railOnly, scrollKey, collapsed, loadingSessions, density, selectMode, renamingId]);
  React.useEffect(() => {
    dragIdRef.current && cancelDrag();
  }, [layoutKey, folds, density, selectMode, railOnly, renamingId]);
  const clearEntryTimers = () => {
      for (const [timer, { items: items, token: token }] of entryTimersRef.current) {
        clearTimeout(timer);
        for (const item of items)
          entryTokensRef.current.get(item) === token &&
            (item.removeAttribute("data-csb-enter-row"), entryTokensRef.current.delete(item));
      }
      entryTimersRef.current.clear();
    },
    navigateList = (event) => {
      if (
        isComposing(event) ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !event.target.matches?.('.csb-row-text[role="button"]')
      )
        return;
      const key = event.key;
      if (key !== "ArrowDown" && key !== "ArrowUp" && key !== "Home" && key !== "End") return;
      const list = listRef.current;
      if (!list) return;
      const buttons = list.querySelectorAll('.csb-row:not(.is-archived) .csb-row-text[role="button"]');
      if (buttons.length === 0) return;
      const focused = doc.activeElement?.closest?.('.csb-row-text[role="button"]') || null,
        currentIndex = focused ? Array.prototype.indexOf.call(buttons, focused) : -1;
      let nextIndex;
      key === "Home"
        ? (nextIndex = 0)
        : key === "End"
          ? (nextIndex = buttons.length - 1)
          : currentIndex < 0
            ? (nextIndex = key === "ArrowDown" ? 0 : buttons.length - 1)
            : (nextIndex = Math.min(
                buttons.length - 1,
                Math.max(0, currentIndex + (key === "ArrowDown" ? 1 : -1)),
              ));
      event.preventDefault();
      event.stopPropagation();
      buttons[nextIndex].focus({
        preventScroll: true,
      });
      revealSidebarRow(list, buttons[nextIndex].closest("[data-csb-row]"));
    };
  return {
    cancelDrag_private: cancelDrag,
    beginDrag_private: beginDrag,
    dragOver_private: dragOver,
    dropPinned_private: dropPinned,
    dragLeave_private: dragLeave,
    navigateList_private: navigateList,
    layoutKey_private: layoutKey,
    renamingId_private: renamingId,
    clearEntryTimers_private: clearEntryTimers,
    resetDragPreview_private: resetDragPreview,
  };
}
