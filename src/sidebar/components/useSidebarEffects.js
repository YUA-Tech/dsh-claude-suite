export function useSidebarEffects({
  cssCompute,
  ensureLazy,
  selectorsModule,
  MUTATION_ATTR,
  MUTATION_CHILD,
  CHAT_FLOW_SELECTOR,
  isComposing,
  saveSidebarPrefs,
  sidebarPlacement,
  overlaySelector,
  React,
  env,
  cse,
  domBus,
  spatial,
  stream,
  icons,
  doc,
  animateSidebar,
  motionScale,
  collapsed,
  drawer,
  railOnly,
  sidebarRef,
  previewTriggerRef,
  previewRef,
  focusPreviewRef,
  setPanels,
  previewOpen,
  searchText,
  notice,
  setNotice,
  view,
  orderBy,
  archiveFilter,
  manualOrder,
  density,
  workspaceOrder,
  workspaceFilter,
  setNow,
  setSelection,
  setBatchRequest,
  setRename,
  renamePendingRef,
  mountedRef,
  pendingFramesRef,
  infoRow,
  infoTimerRef,
  infoAnchorRef,
  infoPanelRef,
  infoAnimationRef,
  infoBoundsRef,
  hideInfo,
  hasOverlay,
  closePreview,
  cancelDrag,
}) {
  React.useEffect(() => {
    let alive = true;
    ensureLazy()
      .then((chunk) => {
        if (!alive || typeof chunk?.initControls != "function") return;
        setPanels(chunk.initControls(selectorsModule).createSidebarControls(React, env, icons, cse, cssCompute));
      })
      .catch((err) => {
        env.console?.error?.("[claude-suite] 侧栏面板延迟加载失败，其余模块继续", err);
      });
    return () => {
      alive = false;
    };
  }, []);
  React.useLayoutEffect(() => {
    const panel = infoPanelRef.current,
      anchor = infoAnchorRef.current;
    if (!panel || !anchor?.isConnected || !infoRow) return;
    const previousBounds = infoAnimationRef.current ? panel.getBoundingClientRect() : infoBoundsRef.current,
      offsetHeight = panel.offsetHeight,
      placement = sidebarPlacement(
        anchor.getBoundingClientRect(),
        infoRow.width,
        offsetHeight,
        env.innerWidth,
        env.innerHeight,
      ),
      previousAnimation = infoAnimationRef.current,
      scale = motionScale(),
      deltaX = previousBounds ? previousBounds.left - placement.x : 0,
      deltaY = previousBounds ? previousBounds.top - placement.y : 0,
      track =
        scale &&
        typeof panel.animate == "function" &&
        Math.abs(deltaX) < 70 &&
        Math.abs(deltaY) < 110 &&
        Math.abs(deltaX) + Math.abs(deltaY) > 1
          ? cse.motion.retargetTrack(
              panel,
              previousAnimation,
              [deltaX, deltaY],
              140 * scale,
              70,
              "cubic-bezier(.2,.8,.2,1)",
              "transform",
              "sidebar-hover",
            )
          : null,
      layerHint =
        track && previousAnimation
          ? cse.motion.layerHint(panel, "transform", infoRow.width * offsetHeight)
          : 0;
    if (
      (cse.style.property(panel, "left", placement.x + "px"),
      cse.style.property(panel, "top", placement.y + "px"),
      (infoAnimationRef.current = null),
      (infoBoundsRef.current = {
        left: placement.x,
        top: placement.y,
      }),
      track)
    )
      try {
        const animation = animateSidebar("sidebar-hover", panel, track.frames, {
          id: "claude-sidebar-hover-position",
          ...track.timing,
          cseLayerArea: layerHint,
        });
        infoAnimationRef.current = animation;
        const release = () => {
          infoAnimationRef.current === animation && (infoAnimationRef.current = null);
        };
        animation.finished.then(release, release);
      } catch {}
    previousAnimation &&
      previousAnimation.playState !== "idle" &&
      previousAnimation.playState !== "finished" &&
      previousAnimation.cancel();
  }, [infoRow]);
  React.useLayoutEffect(() => {
    if (!infoRow || typeof env.ResizeObserver != "function") return;
    const panel = infoPanelRef.current,
      anchor = infoAnchorRef.current;
    if (!panel || !anchor) return;
    const observer = new env.ResizeObserver(() => {
      if (!panel.isConnected || !anchor.isConnected || infoAnchorRef.current !== anchor) return;
      const placement = sidebarPlacement(
        anchor.getBoundingClientRect(),
        infoRow.width,
        panel.offsetHeight,
        env.innerWidth,
        env.innerHeight,
      );
      (panel.style.left !== placement.x + "px" || panel.style.top !== placement.y + "px") &&
        (infoAnimationRef.current?.cancel(),
        (infoAnimationRef.current = null),
        (panel.style.left = placement.x + "px"),
        (panel.style.top = placement.y + "px"),
        (infoBoundsRef.current = {
          left: placement.x,
          top: placement.y,
        }));
    });
    return (observer.observe(panel), observer.observe(anchor), () => observer.disconnect());
  }, [infoRow]);
  React.useLayoutEffect(() => {
    if (!previewOpen || !railOnly || !previewRef.current || !previewTriggerRef.current) return;
    const preview = previewRef.current,
      trigger = previewTriggerRef.current,
      positionPreview = () => {
        if (!preview.isConnected || !trigger.isConnected) return;
        let placement = sidebarPlacement(
          trigger.getBoundingClientRect(),
          280,
          preview.offsetHeight,
          env.innerWidth,
          env.innerHeight,
        );
        if (spatial && spatial.getRegions("sidebar-preview").length > 0)
          placement = spatial.avoidRegions(
            placement,
            "sidebar-preview",
            {
              width: env.innerWidth,
              height: env.innerHeight,
            },
            8,
          );
        else {
          const bounds = doc.querySelector(".csb-usage:not(.is-hidden)")?.getBoundingClientRect();
          bounds &&
            placement.x < bounds.right &&
            placement.x + placement.width > bounds.left &&
            placement.y < bounds.bottom &&
            placement.y + placement.height > bounds.top &&
            bounds.bottom + placement.height + 16 <= env.innerHeight &&
            (placement.y = bounds.bottom + 8);
        }
        preview.style.left = placement.x + "px";
        preview.style.top = placement.y + "px";
        preview.dataset.side = placement.side;
      };
    if (
      (positionPreview(),
      focusPreviewRef.current &&
        ((focusPreviewRef.current = false),
        (preview.querySelector(".csb-v2-recent-row") || preview.querySelector("button"))?.focus({
          preventScroll: true,
        })),
      typeof env.ResizeObserver != "function")
    )
      return;
    const observer = new env.ResizeObserver(positionPreview);
    return (observer.observe(preview), observer.observe(trigger), () => observer.disconnect());
  }, [previewOpen, railOnly]);
  React.useEffect(() => {
    if (railOnly && !previewOpen) return;
    setNow(Date.now());
    let timer = 0;
    const startTick = () => {
      if (timer || cse?.paused?.() || doc.visibilityState === "hidden") return;
      timer = setInterval(() => {
        doc.visibilityState !== "hidden" && !stream?.isStreaming?.() && setNow(Date.now());
      }, 3e4);
    };
    const stopTick = () => {
      if (!timer) return;
      clearInterval(timer);
      timer = 0;
    };
    const onVis = () => {
      if (cse?.paused?.() || doc.visibilityState === "hidden") stopTick();
      else {
        !stream?.isStreaming?.() && setNow(Date.now());
        startTick();
      }
    };
    if (!cse?.onActivity) doc.addEventListener?.("visibilitychange", onVis);
    const offActivity = cse?.onActivity?.(onVis);
    startTick();
    return () => {
      offActivity?.();
      stopTick();
      doc.removeEventListener?.("visibilitychange", onVis);
    };
  }, [railOnly, previewOpen]);
  React.useEffect(() => {
    spatial?.notifyLayoutShift("sidebar", {
      collapsed: !!collapsed,
      drawer: !!drawer,
      rail: railOnly,
    });
  }, [collapsed, drawer, railOnly]);
  React.useEffect(() => {
    mountedRef.current = true;
    const syncVisibility = () =>
      sidebarRef.current?.toggleAttribute("data-csb-window-hidden", doc.visibilityState === "hidden");
    syncVisibility();
    const onVisibilityChange = () => {
        syncVisibility();
        doc.visibilityState !== "hidden" ? setNow(Date.now()) : (hideInfo(), closePreview());
      },
      onPointerDown = (event) => {
        infoPanelRef.current?.contains(event?.target) || hideInfo();
        !previewRef.current?.contains(event?.target) &&
          !previewTriggerRef.current?.contains(event?.target) &&
          closePreview();
      },
      onKeyDown = (event) => {
        event.key !== "Escape" ||
          isComposing(event) ||
          (hideInfo(), previewRef.current?.contains(doc.activeElement) ? closePreview(true) : closePreview());
      },
      onResize = () => {
        hideInfo();
        closePreview();
      },
      onFocusIn = (event) => {
        sidebarRef.current?.contains(event.target) || hideInfo();
        previewRef.current &&
          !previewRef.current.contains(event.target) &&
          event.target !== previewTriggerRef.current &&
          closePreview();
      },
      unsubscribeOverlays = domBus.subscribe(
        (event) =>
          domBus.recordClosest(event, CHAT_FLOW_SELECTOR)
            ? false
            : domBus.changesStructure(event, overlaySelector),
        () => {
          hasOverlay() && (hideInfo(), closePreview());
        },
        MUTATION_CHILD | MUTATION_ATTR,
      );
    return (
      doc.addEventListener("focusin", onFocusIn),
      doc.addEventListener("visibilitychange", onVisibilityChange),
      doc.addEventListener("keydown", onKeyDown),
      doc.addEventListener("pointerdown", onPointerDown, true),
      env.addEventListener("resize", onResize),
      () => {
        mountedRef.current = false;
        for (const nt of pendingFramesRef.current) (cse?.frames?.sidebar ?? env).cancelAnimationFrame?.(nt);
        pendingFramesRef.current.clear();
        unsubscribeOverlays();
        clearTimeout(infoTimerRef.current);
        infoAnimationRef.current?.cancel();
        doc.removeEventListener("focusin", onFocusIn);
        doc.removeEventListener("visibilitychange", onVisibilityChange);
        doc.removeEventListener("keydown", onKeyDown);
        doc.removeEventListener("pointerdown", onPointerDown, true);
        env.removeEventListener("resize", onResize);
      }
    );
  }, []);
  React.useEffect(() => {
    saveSidebarPrefs(view, workspaceOrder, density, env, {
      orderBy,
      archiveFilter,
      manualOrder,
    });
  }, [view, workspaceOrder, density, orderBy, archiveFilter, manualOrder]);
  React.useEffect(() => {
    hideInfo();
    closePreview();
    setSelection(new Set());
    setBatchRequest(null);
    renamePendingRef.current || setRename((e) => (e?.busy ? e : null));
    cancelDrag();
  }, [view, workspaceFilter, searchText, archiveFilter, collapsed]);
  React.useEffect(() => {
    railOnly || closePreview();
  }, [railOnly]);
  React.useEffect(() => {
    if (!notice) return;
    const timerId = setTimeout(() => setNotice(null), 6500);
    return () => clearTimeout(timerId);
  }, [notice]);
}
