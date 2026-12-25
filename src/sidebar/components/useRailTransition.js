export function useRailTransition({
  React,
  sidebarRef,
  railMotionRef,
  railOnly,
  drawer,
  samplePoseTrack,
  motionScale,
  spatial,
  cse,
  animateSidebar,
  clamp,
}) {
  React.useLayoutEffect(() => {
    const nav = sidebarRef.current,
      rail = railMotionRef.current;
    if (!nav) return;
    const changed = rail.rail !== null && rail.rail !== railOnly && !drawer,
      previousBounds = new Map(),
      markSample = changed && rail.markAnim ? samplePoseTrack(rail.markTrack, rail.markAnim) : null;
    if (changed && rail.animations.size > 0) {
      for (const [key, previous] of rail.icons)
        previous.icon?.isConnected && previousBounds.set(key, previous.icon.getBoundingClientRect());
      for (const animation of rail.animations) animation.cancel();
      rail.animations.clear();
      rail.markAnim = null;
      rail.markTrack = null;
    }
    const icons = new Map();
    for (const wrapper of nav.querySelectorAll("[data-csb-shared-icon]")) {
      const icon = wrapper.querySelector("svg");
      icon &&
        icons.set(wrapper.getAttribute("data-csb-shared-icon"), {
          icon,
          rect: icon.getBoundingClientRect(),
        });
    }
    const scale = motionScale();
    if (changed && scale) {
      rail.markAnim?.cancel();
      rail.markAnim = null;
      rail.markTrack = null;
      for (const animation of rail.animations) animation.cancel();
      rail.animations.clear();
      for (const [key, current] of icons) {
        const previousRect = previousBounds.get(key) || rail.icons.get(key)?.rect;
        if (
          !previousRect ||
          !previousRect.width ||
          !current.rect.width ||
          typeof current.icon.animate != "function"
        )
          continue;
        if (spatial?.morphElement) {
          const morph = spatial.morphElement("csb-icon:" + key, current.icon, previousRect, current.rect, {
            duration: 195 * scale,
            easing: "cubic-bezier(.2,.8,.2,1)",
            fromOpacity: 0.76,
            maxDx: 64,
            maxDy: 120,
            family: "sidebar-icon",
            id: "claude-sidebar-shared-icon",
          });
          if (morph?.animation) {
            rail.animations.add(morph.animation);
            const release = () => rail.animations.delete(morph.animation);
            morph.animation.finished.then(release, release);
          }
          continue;
        }
        const deltaX = previousRect.left - current.rect.left,
          deltaY = previousRect.top - current.rect.top;
        if (!(Math.abs(deltaX) > 44 || Math.abs(deltaY) > 100 || !cse.motion.allowDecoration()))
          try {
            const animation = animateSidebar(
              "sidebar-icon",
              current.icon,
              [
                {
                  transform: `translate(${deltaX}px,${deltaY}px)`,
                  opacity: 0.72,
                },
                {
                  transform: "none",
                  opacity: 1,
                },
              ],
              {
                id: "claude-sidebar-shared-icon",
                duration: 190 * scale,
                easing: "cubic-bezier(.2,.8,.2,1)",
              },
            );
            rail.animations.add(animation);
            const release = () => rail.animations.delete(animation);
            animation.finished.then(release, release);
          } catch {}
      }
      const mark = nav
        .querySelector(railOnly ? ".csb-rail-mark" : ".csb-mark")
        ?.querySelector(".csb-mark-pane");
      if (mark && cse.motion.allowDecoration() && typeof mark.animate == "function")
        try {
          const offset = railOnly ? -6.8 : 6.8,
            startX = markSample?.pose ? clamp(offset + markSample.pose.x, -6.8, 6.8) : offset,
            track = cse.motion.poseTransition(
              {
                x: startX,
              },
              {
                x: 0,
              },
              360 * scale,
              "cubic-bezier(.22, 1, .36, 1)",
              markSample?.velocity || null,
            ),
            animation = animateSidebar(
              "sidebar-icon",
              mark,
              track.poses.map((xt, jt) => ({
                transform: `translateX(${xt.x}px)`,
                offset: track.offsets[jt],
              })),
              {
                id: "claude-sidebar-mark-pane",
                ...track.timing,
                delay: markSample ? 0 : 30 * scale,
                fill: "backwards",
              },
            );
          rail.markAnim = animation;
          rail.markTrack = track;
          rail.animations.add(animation);
          const release = () => {
            rail.animations.delete(animation);
            rail.markAnim === animation && ((rail.markAnim = null), (rail.markTrack = null));
          };
          animation.finished.then(release, release);
        } catch {}
    }
    rail.rail = railOnly;
    rail.icons = icons;
  }, [railOnly, drawer]);
}
