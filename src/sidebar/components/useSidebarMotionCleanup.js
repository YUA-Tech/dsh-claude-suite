export function useSidebarMotionCleanup({
  React,
  rowAnimationsRef,
  clearEntryTimers,
  cancelSelectionSlide,
  cancelDrag,
  railMotionRef,
  hideInfo,
  closePreview,
  layoutRef,
  isComposing,
  dragIdRef,
  doc,
  env,
  media,
  reducedMotionQuery,
  forcedColorsQuery,
  studio,
  resetDragPreview,
}) {
  React.useEffect(() => {
    const stopRows = () => {
        for (const animation of rowAnimationsRef.current.values()) animation.cancel();
        rowAnimationsRef.current.clear();
        clearEntryTimers();
      },
      stopInteractions = () => {
        cancelSelectionSlide();
        cancelDrag();
        for (const animation of railMotionRef.current.animations) animation.cancel();
        railMotionRef.current.animations.clear();
        railMotionRef.current.markAnim = null;
        railMotionRef.current.markTrack = null;
        railMotionRef.current.icons.clear();
        hideInfo();
        closePreview();
      },
      resetLayout = () => {
        stopInteractions();
        stopRows();
        layoutRef.current = null;
      },
      stopMotion = () => {
        stopInteractions();
        stopRows();
      },
      onKeyDown = (event) => {
        event.key === "Escape" && !isComposing(event) && dragIdRef.current && cancelDrag();
      },
      cancelIfDragging = () => {
        dragIdRef.current && cancelDrag();
      };
    doc.addEventListener("visibilitychange", resetLayout);
    env.addEventListener("resize", resetLayout);
    doc.addEventListener("keydown", onKeyDown);
    doc.addEventListener("dragend", cancelIfDragging, true);
    env.addEventListener("blur", cancelIfDragging);
    const unsubscribeReduced = media.subscribe(reducedMotionQuery, stopMotion),
      unsubscribeForced = media.subscribe(forcedColorsQuery, stopInteractions),
      offSidebar = studio.subscribe(() => {
        if (studio.blocked("sidebar")) stopMotion();
      });
    return () => {
      doc.removeEventListener("visibilitychange", resetLayout);
      env.removeEventListener("resize", resetLayout);
      doc.removeEventListener("keydown", onKeyDown);
      doc.removeEventListener("dragend", cancelIfDragging, true);
      env.removeEventListener("blur", cancelIfDragging);
      offSidebar();
      unsubscribeReduced();
      unsubscribeForced();
      cancelSelectionSlide();
      resetDragPreview();
      stopRows();
      for (const animation of railMotionRef.current.animations) animation.cancel();
      railMotionRef.current.markAnim = null;
      railMotionRef.current.markTrack = null;
    };
  }, []);
}
