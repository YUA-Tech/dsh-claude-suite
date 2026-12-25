export function useSelectionSlide({
  React,
  listRef,
  selectionLayerRef,
  selectionRef,
  activePanelId,
  selectMode,
  railOnly,
  rename,
  activeSessionId,
  selectionTransition,
  dragIdRef,
  motionScale,
  layoutKey,
  density,
  cancelSelectionSlide,
  samplePoseTrack,
  spatial,
  rowAnimationsRef,
  cse,
  studio,
  animateSidebar,
  folds,
}) {
  React.useLayoutEffect(() => {
    const list = listRef.current,
      layer = selectionLayerRef.current,
      selection = selectionRef.current,
      selectedId = activePanelId || selectMode || railOnly || rename ? null : activeSessionId;
    const transition = selectionTransition(
      selection,
      list,
      layer,
      selectedId,
      dragIdRef.current,
      motionScale,
      layoutKey,
      density,
      cancelSelectionSlide,
    );
    if (!transition) return;
    const { target, source, scale } = transition;
    const targetRow = target?.querySelector(".csb-row"),
      sourceRow = source?.querySelector(".csb-row"),
      interrupted = !!(selection.animation && !layer.hidden),
      sample = interrupted ? samplePoseTrack(selection.track, selection.animation) : null,
      anchor =
        spatial?.peekAnchor?.("session-open", 600)?.meta?.id === selectedId
          ? spatial.consumeAnchor("session-open", 600)
          : null,
      originRect = interrupted
        ? layer.getBoundingClientRect()
        : anchor?.rect || sourceRow?.getBoundingClientRect() || null;
    if ((cancelSelectionSlide(), !targetRow || !target || typeof layer.animate != "function")) return;
    const bounds = list.getBoundingClientRect(),
      targetRect = targetRow.getBoundingClientRect();
    if (
      targetRect.bottom <= bounds.top ||
      targetRect.top >= bounds.bottom ||
      targetRect.height <= 0 ||
      targetRect.width <= 0 ||
      rowAnimationsRef.current.has(target) ||
      (source && rowAnimationsRef.current.has(source)) ||
      !cse.motion.allowDecoration()
    )
      return;
    const findGroup = (node) => {
        if (!node) return null;
        for (
          let previousElementSibling = node.previousElementSibling;
          previousElementSibling;
          previousElementSibling = previousElementSibling.previousElementSibling
        )
          if (previousElementSibling.hasAttribute("data-csb-motion-key"))
            return previousElementSibling.getAttribute("data-csb-motion-key");
        return null;
      },
      maxDistance = Math.min(240, bounds.height * 0.65),
      canSlide = !!(
        originRect &&
        originRect.width > 0 &&
        originRect.height > 0 &&
        ((anchor && !interrupted) ||
          (source &&
            findGroup(target) === findGroup(source) &&
            originRect.bottom > bounds.top &&
            originRect.top < bounds.bottom &&
            Math.abs(targetRect.top - originRect.top) <= maxDistance))
      );
    layer.style.left = targetRect.left - bounds.left + list.scrollLeft + "px";
    layer.style.top = targetRect.top - bounds.top + list.scrollTop + "px";
    layer.style.width = targetRect.width + "px";
    layer.style.height = targetRect.height + "px";
    layer.hidden = false;
    selection.node = list;
    selection.layoutKey = layoutKey;
    selection.density = density;
    list.setAttribute("data-csb-active-slide", "");
    try {
      let track = null,
        frames,
        timing;
      if (canSlide) {
        const deltaY = anchor
            ? Math.max(-48, Math.min(48, originRect.top - targetRect.top))
            : originRect.top - targetRect.top,
          deltaX = anchor
            ? Math.max(-32, Math.min(32, originRect.left - targetRect.left))
            : originRect.left - targetRect.left,
          scaleX = anchor ? Math.max(0.75, Math.min(1.25, originRect.width / targetRect.width)) : 1,
          scaleY = Math.max(0.4, Math.min(2, originRect.height / targetRect.height)),
          distanceRatio = Math.min(1, Math.hypot(deltaX, deltaY) / Math.max(1, maxDistance)),
          baseDuration = (anchor ? 200 : 145 + distanceRatio * 70) * scale,
          duration =
            interrupted && cse.motion.retargetDuration
              ? cse.motion.retargetDuration(baseDuration, Math.hypot(deltaX, deltaY), maxDistance, true)
              : baseDuration;
        track = cse.motion.poseTransition(
          {
            x: deltaX,
            y: deltaY,
            sx: scaleX,
            sy: scaleY,
          },
          {
            x: 0,
            y: 0,
            sx: 1,
            sy: 1,
          },
          Math.max(110 * scale, duration),
          "cubic-bezier(.22, 1, .36, 1)",
          sample?.velocity || null,
        );
        frames = track.poses.map((pose, index) => ({
          transform: `translate3d(${pose.x}px,${pose.y}px,0) scale(${pose.sx},${pose.sy})`,
          offset: track.offsets[index],
        }));
        timing = track.timing;
      } else
        ((frames = [
          {
            opacity: 0,
            transform: "scaleY(0.95)",
          },
          {
            opacity: 1,
            transform: "none",
          },
        ]),
          (timing = {
            duration: studio.fadeMs * scale,
            easing: "cubic-bezier(.33, 1, .68, 1)",
          }));
      const animation = animateSidebar("sidebar-slide", layer, frames, {
        id: "claude-sidebar-active-slide",
        ...timing,
      });
      selection.track = track;
      selection.animation = animation;
      const finish = () => {
        selection.animation === animation &&
          ((selection.animation = null),
          (selection.track = null),
          list.removeAttribute("data-csb-active-slide"),
          (layer.hidden = true));
      };
      animation.finished.then(finish, finish);
    } catch {
      cancelSelectionSlide();
    }
  }, [activeSessionId, activePanelId, selectMode, railOnly, layoutKey, folds, density, rename]);
}
