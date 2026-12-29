import { renderSidebarFooter } from "./components/renderSidebarFooter.js";
import { renderBatchBar } from "./components/renderBatchBar.js";
import { useSessionRename } from "./components/useSessionRename.js";
import { useSidebarEffects } from "./components/useSidebarEffects.js";
import { useContentSearch } from "./components/contentSearch.js";
import { useSidebarRows } from "./components/useSidebarRows.js";
import { useSidebarDrag } from "./components/useSidebarDrag.js";
import { useRowMotion } from "./components/useRowMotion.js";
import { useSelectionSlide } from "./components/useSelectionSlide.js";
import { useRailTransition } from "./components/useRailTransition.js";
import { useSidebarMotionCleanup } from "./components/useSidebarMotionCleanup.js";
import { useSidebarFocus } from "./components/useSidebarFocus.js";
import { createRowRenderers } from "./components/createRowRenderers.js";
import { renderNavigation } from "./components/renderNavigation.js";
import { renderOverlays } from "./components/renderOverlays.js";
import { selectionTransition } from "./selection.js";
import { bindRailMotion } from "./railMotion.js";
import { bindRailHoverPeek } from "./railHover.js";
import { mountTitlebarMark } from "./titlebarMark.js";
import { runSidebarBatch } from "./batch.js";
import { createExitRef } from "./exit.js";
import { ensureLazy } from "../engine/lazy.js";
import { createLeadingControls } from "./components/leadingControls.js";

// Only the selected blank survives visibleSidebarSession. Its host timestamp
// may predate the current draft, so keep it above ordinary history.

export function compareSidebarRows(a, b, manual) {
  if (a.pinned !== b.pinned) return a.pinned - b.pinned;
  if (a.isArchived !== b.isArchived) return a.isArchived ? 1 : -1;
  if (!a.isArchived) {
    if (a.blank !== b.blank) return a.blank ? -1 : 1;
    if (manual) return manual.get(a.id) - manual.get(b.id);
  }
  return b.updatedAt - a.updatedAt;
}

export default function initComponents(
  studio,
  commonModule,
  poseModule,
  cseModule,
  selectorsModule,
  tokensModule,
  nativeModule,
  actionsModule,
  storageModule,
) {
  const { MUTATION_ATTR, MUTATION_CHILD } = cseModule,
    { asMs, clamp, lastOf } = commonModule,
    { CHAT_FLOW_SELECTOR, OVERLAY_SELECTOR, isComposing, liveUiElement } = selectorsModule,
    { planSidebarMotion, samplePoseTrack, sampleTrackOffset } = poseModule,
    { CLAUDE_SPARK_PATH, CLAUDE_SPARK_VIEWBOX } = tokensModule,
    { projectUsageRow } = nativeModule,
    { SIDEBAR_WORKSPACE_MENU } = actionsModule,
    {
      buildDragLayoutKey,
      buildWorkspaceRows,
      canBatch,
      captureSidebarScroll,
      isActiveStatusKind,
      mergePinOrder,
      movePinned,
      pinDragShifts,
      pinDragTarget,
      pruneSidebarSelection,
      readScrollMemory,
      readSidebarPrefs,
      rememberScroll,
      resolveSidebarStatus,
      restoreSidebarScroll,
      revealSidebarRow,
      saveScrollMemory,
      saveSidebarPrefs,
      scrollViewKey,
      sessionPassesArchiveFilter,
      sidebarPlacement,
      sidebarSessionTitle,
      sidebarStatusLabel,
      visibleSidebarSession,
      workspaceKey,
    } = storageModule,
    reducedMotionQuery = "(prefers-reduced-motion: reduce)",
    forcedColorsQuery = "(forced-colors: active)",
    batchLabels = Object.freeze({
      pin: "batchPin",
      unpin: "batchUnpin",
      archive: "batchArchive",
      restore: "batchRestore",
      delete: "batchDelete",
    }),
    batchOptions = Object.freeze(Object.entries(batchLabels)),
    modalSelector =
      '[role="dialog"][aria-modal="true"], dialog[open], [data-shortcut-modal="settings"], [data-context-menu], [role="menu"]',
    overlaySelector = OVERLAY_SELECTOR + ', dialog[open], [data-shortcut-modal="settings"]',
    emptyStore = {
      getSnapshot: () => null,
      subscribe: () => () => {},
    };
  function createSidebarComponents(
    React,
    {
      env,
      cse,
      domBus,
      media,
      cssCompute = null,
      spatial = null,
      stream = null,
      usageStore,
      getSessions,
      deleteSource,
      workspaceRequest,
      icons,
      DeleteSessionDialog,
    },
  ) {
    const createElement = React.createElement,
      doc = env.document,
      readStyle = env.getComputedStyle || globalThis.getComputedStyle,
      isMac = typeof doc !== "undefined" && doc.documentElement.getAttribute("data-platform") === "darwin",
      shortcutKeys = {
        primary: isMac ? "⌘" : "Ctrl",
        alt: isMac ? "⌥" : "Alt",
        shift: isMac ? "⇧" : "Shift",
      },
      {
        glyph,
        panelGlyph,

        opticalIcon,
        PlusIcon,
        NewChatIcon,
        SearchIcon,
        CloseIcon,
        FolderIcon,
        PinIcon,
        ProjectFolderIcon,
        ProjectChevron,
        RecentIcon,
        RenameIcon,
        CopyIcon,
        ArchiveIcon,
        RestoreIcon,
        GripIcon,
        MoreIcon,
        BranchIcon,
        SessionStatusGlyph,
        DotIcon,
        MarkIcon,
        TrashIcon,
      } = icons,
      animateSidebar = (Be, St, Mt, zt, Ee = false) => cse.motion.animate(St, Mt, zt, Be, Ee);
    const sharedIcon = (kind, Icon, size) =>
      createElement(
        "span",
        {
          className: "csb-v2-shared",
          "data-csb-shared-icon": kind,
        },
        createElement(Icon, { size }),
      );
    function motionScale() {
      if (studio.blocked("sidebar")) return 0;
      if (cssCompute)
        return cssCompute.motionScale({
          respectForcedColors: true,
          fallback: 0,
        });
      try {
        if (
          doc.visibilityState !== "visible" ||
          media.matches(reducedMotionQuery) ||
          media.matches(forcedColorsQuery)
        )
          return 0;
        const rawScale = readStyle(doc.documentElement).getPropertyValue("--motion").trim(),
          scale = rawScale === "" ? 1 : Number(rawScale);
        return Number.isFinite(scale) ? Math.max(0, Math.min(2, scale)) : 1;
      } catch {
        return 0;
      }
    }
    function CodexSidebar(props) {
      const {
          collapsed,
          drawer,
          renderSlot,
          t: translate,
          actions,
          useSessions,
          useWorkspaces,
          usePanelInfo,
          usePanels,
          useListNotice,
          requestSessionRename,
          useRowLeading,
          useRowTrailing,
          useRowHover,
          useLegacyMenu,
          useSidebarStatus,
          useWorkspaceDirectory,
        } = props,
        railOnly = collapsed && !drawer,
        sessionsSnapshot = useSessions((e) => e),
        sidebarStatus = useSidebarStatus((e) => e),
        rawWorkspaces = useWorkspaces((e) => e.items),
        defaultWorkspace = translate("defaultWorkspace"),
        workspaceItems = React.useMemo(() => rawWorkspaces?.map(item =>
          item.title === "default-workspace" ? { ...item, title: defaultWorkspace } : item
        ), [rawWorkspaces, defaultWorkspace]),
        workspacePhase = useWorkspaces((e) => e.phase),
        archivedIds = useWorkspaces((e) => e.archivedSessionIds),
        pinnedIds = useWorkspaces((e) => e.pinnedSessionIds),
        activePanelId = usePanelInfo((e) => e.activePanelId),
        panelsSnapshot = usePanels((e) => e),
        sidebarRef = React.useRef(null),
        previewTriggerRef = React.useRef(null),
        previewRef = React.useRef(null),
        focusPreviewRef = React.useRef(false),
        [panels, setPanels] = React.useState(null),
        [previewOpen, setPreviewOpen] = React.useState(false),
        [previewBounds, setPreviewBounds] = React.useState(null),
        searchRef = React.useRef(null),
        searchTriggerRef = React.useRef(null),
        addWorkspaceRef = React.useRef(null),
        expandButtonRef = React.useRef(null),
        collapseButtonRef = React.useRef(null),
        [searchText, setSearchText] = React.useState(""),
        [searchOpen, setSearchOpen] = React.useState(false),
        [pendingSearch, setPendingSearch] = React.useState(false),
        [focusRequest, setFocusRequest] = React.useState(null),
        [notice, setNotice] = React.useState(null),
        [initialPrefs] = React.useState(() => readSidebarPrefs(env)),
        [view, setView] = React.useState(initialPrefs.view),
        [orderBy, setOrderBy] = React.useState(initialPrefs.orderBy),
        [archiveFilter, setArchiveFilter] = React.useState(initialPrefs.archiveFilter),
        [manualOrder, setManualOrder] = React.useState(initialPrefs.manualOrder),
        showArchived = archiveFilter !== "hide",
        [density, setDensity] = React.useState(initialPrefs.density),
        [workspaceOrder, setWorkspaceOrder] = React.useState(initialPrefs.order),
        [workspaceFilter, setWorkspaceFilter] = React.useState("all"),
        [folds, setFolds] = React.useState(() => new Set()),
        [now, setNow] = React.useState(Date.now),
        [selectMode, setSelectMode] = React.useState(false),
        [selection, setSelection] = React.useState(() => new Set()),
        [batchRequest, setBatchRequest] = React.useState(null),
        [batchBusy, setBatchBusy] = React.useState(false),
        [rename, setRename] = React.useState(null),
        renameInputRef = React.useRef(null),
        renamePendingRef = React.useRef(false),
        batchBusyRef = React.useRef(false),
        manualDragRef = React.useRef(null),
        mountedRef = React.useRef(true),
        batchSnapshotRef = React.useRef(null),
        dragIdRef = React.useRef(null),
        dragStateRef = React.useRef(null),
        dragFrameRef = React.useRef(null),
        pendingFramesRef = React.useRef(new Set()),
        [dropTarget, setDropTarget] = React.useState(null),
        [infoRow, setInfoRow] = React.useState(null),
        infoTimerRef = React.useRef(null),
        pendingInfoRef = React.useRef(null),
        infoAnchorRef = React.useRef(null),
        infoPanelRef = React.useRef(null),
        exitRefs = React.useMemo(
          () => ({
            batch: createExitRef(env, cse),
            notice: createExitRef(env, cse),
            info: createExitRef(env, cse, (e) => {
              infoPanelRef.current = e;
            }),
          }),
          [],
        ),
        infoAnimationRef = React.useRef(null),
        infoBoundsRef = React.useRef(null),
        infoPendingRef = React.useRef(false),
        clock = cse?.frames?.sidebar ?? env,
        nextFrame = (e) => {
          if (typeof clock.requestAnimationFrame != "function") {
            e();
            return;
          }
          const frameId = clock.requestAnimationFrame(() => {
            pendingFramesRef.current.delete(frameId);
            mountedRef.current && e();
          });
          if (frameId) pendingFramesRef.current.add(frameId);
        },
        hideInfo = () => {
          clearTimeout(infoTimerRef.current);
          pendingInfoRef.current = null;
          infoAnchorRef.current = null;
          infoPendingRef.current = false;
          setInfoRow(null);
          infoAnimationRef.current?.cancel();
          infoAnimationRef.current = null;
          infoBoundsRef.current = null;
        },
        scheduleHideInfo = () => {
          clearTimeout(infoTimerRef.current);
          infoTimerRef.current = setTimeout(hideInfo, 180);
        },
        hasOverlay = () => {
          for (const e of doc.querySelectorAll(modalSelector))
            if (
              liveUiElement(e) &&
              !sidebarRef.current?.contains(e) &&
              !e.closest('[hidden], [aria-hidden="true"]') &&
              e.getClientRects().length
            )
              return true;
          return false;
        },
        scheduleInfo = (e, g) => {
          !e ||
            doc.visibilityState !== "visible" ||
            hasOverlay() ||
            (clearTimeout(infoTimerRef.current),
            (pendingInfoRef.current = e),
            (infoTimerRef.current = setTimeout(
              () => {
                if (
                  !e.isConnected ||
                  pendingInfoRef.current !== e ||
                  doc.visibilityState !== "visible" ||
                  hasOverlay()
                )
                  return;
                const bounds = e.getBoundingClientRect(),
                  le = Math.min(258, Math.max(0, env.innerWidth - 16));
                le < 120 ||
                  bounds.bottom < 0 ||
                  bounds.top > env.innerHeight ||
                  ((infoAnchorRef.current = e),
                  (infoPendingRef.current = true),
                  setInfoRow({
                    id: g,
                    ...sidebarPlacement(bounds, le, 150, env.innerWidth, env.innerHeight),
                  }));
              },
              infoPendingRef.current ? 120 : 560,
            )));
        },
        closePreview = (e = false) => {
          focusPreviewRef.current = false;
          setPreviewOpen(false);
          setPreviewBounds(null);
          e &&
            previewTriggerRef.current?.focus({
              preventScroll: true,
            });
        },
        togglePreview = (e) => {
          const g = previewTriggerRef.current;
          if (!(!g || batchBusyRef.current)) {
            if (previewOpen) {
              closePreview();
              return;
            }
            env.innerWidth < 160 ||
              env.innerHeight < 120 ||
              hasOverlay() ||
              (hideInfo(),
              (focusPreviewRef.current = e?.detail === 0),
              setNow(Date.now()),
              setPreviewBounds(
                sidebarPlacement(
                  g.getBoundingClientRect(),
                  280,
                  Math.min(360, env.innerHeight - 16),
                  env.innerWidth,
                  env.innerHeight,
                ),
              ),
              setPreviewOpen(true));
          }
        };
      // The view-options menu and the workspace dialog live in the deferred
      // chunk: they are opened by hand, never on the first paint, so the sidebar
      // asks for them once and renders nothing until they arrive.
      useSidebarEffects({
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
        cancelDrag: () => cancelDrag(),
      });
      const content = useContentSearch(React, getSessions, searchText, archiveFilter, archivedIds, railOnly);
      const {
        counts_private: counts,
        activeSessionId_private: activeSessionId,
        loadingSessions_private: loadingSessions,
        searchTerm_private: searchTerm,
        highlightMatch_private: highlightMatch,
        archivedSet_private: archivedSet,
        workspaceByKey_private: workspaceByKey,
        effectiveFilter_private: effectiveFilter,
        orderedIds_private: orderedIds,
        filteredRows_private: filteredRows,
        recentRows_private: recentRows,
        groups_private: groups,
        visibleRows_private: visibleRows,
        visibleById_private: visibleById,
      } = useSidebarRows({
        compareSidebarRows,
        asMs,
        projectUsageRow,
        buildWorkspaceRows,
        mergePinOrder,
        resolveSidebarStatus,
        sessionPassesArchiveFilter,
        sidebarSessionTitle,
        visibleSidebarSession,
        workspaceKey,
        React,
        usageStore,
        createElement,
        translate,
        railOnly,
        sessionsSnapshot,
        sidebarStatus,
        workspaceItems,
        workspacePhase,
        archivedIds,
        pinnedIds,
        previewOpen,
        searchText,
        contentHits: content?.hits,
        view,
        orderBy,
        archiveFilter,
        manualOrder,
        workspaceOrder,
        setWorkspaceOrder,
        workspaceFilter,
        folds,
        now,
      });
      React.useEffect(() => {
        infoRow && !visibleById.has(infoRow.id) && hideInfo();
      }, [visibleById, infoRow]);
      const selectedIds = [...selection].filter((e) => visibleById.has(e) && !visibleById.get(e).blank);
      React.useEffect(() => {
        loadingSessions ||
          batchBusy ||
          !selectMode ||
          (setSelection((e) => pruneSidebarSelection(e, visibleById)),
          setBatchRequest((e) =>
            e && e.ids.some((g) => !visibleById.has(g) || visibleById.get(g).blank) ? null : e,
          ));
      }, [visibleById, loadingSessions, batchBusy, selectMode]);
      batchSnapshotRef.current = {
        visibleById,
        activeSessionId,
      };
      const toggleSelection = (e) => {
          batchBusyRef.current ||
            (setSelection((g) => {
              const ae = new Set(g);
              return (ae.has(e) ? ae.delete(e) : ae.add(e), ae);
            }),
            setBatchRequest(null));
        },
        confirmBatch = async () => {
          if (!batchRequest || batchBusyRef.current) return;
          const { kind, ids: g } = batchRequest;
          batchBusyRef.current = true;
          setBatchBusy(true);
          setBatchRequest(null);
          hideInfo();
          let result;
          try {
            result = await runSidebarBatch({
              ids: g,
              kind,
              mounted: () => mountedRef.current,
              snapshot: () => batchSnapshotRef.current,
              eligible: canBatch,
              apply: actions.applyBatch,
            });
          } finally {
            batchBusyRef.current = false;
            mountedRef.current &&
              (setBatchBusy(false),
              setSelection(new Set()),
              result &&
                setNotice(
                  translate("batchResult") +
                    ": " +
                    result.succeeded +
                    " / " +
                    result.skipped +
                    " / " +
                    result.failed +
                    (kind === "delete" && result.failed
                      ? " · " + translate(actions.takeDeleteFailure?.() || "deleteFailed")
                      : ""),
                ));
          }
        },
        canReorder = !selectMode && !searchTerm && effectiveFilter === "all" && !batchBusy,
        manualReorder = canReorder && orderBy === "manual",
        reorderSession = (e, g, ae) => {
          manualReorder && setManualOrder(movePinned(orderedIds, e, g, ae));
        };
      React.useEffect(() => {
        (manualReorder && !collapsed) ||
          (manualDragRef.current && ((manualDragRef.current = null), setDropTarget(null)));
      }, [manualReorder, collapsed]);
      const reorderPin = (e, g, ae) => {
          canReorder && setWorkspaceOrder((le) => movePinned(mergePinOrder(pinnedIds, le), e, g, ae));
        },
        listRef = React.useRef(null),
        [scrollMemory] = React.useState(() => readScrollMemory(env)),
        scrollKey = scrollViewKey(view, effectiveFilter, archiveFilter, !!searchTerm),
        scrollStateRef = React.useRef({
          key: null,
          node: null,
          ready: false,
          timer: null,
          record: null,
        }),
        revealedSessionRef = React.useRef(null),
        saveScroll = (e = false) => {
          const g = scrollStateRef.current;
          if (
            (g.timer !== null && (clearTimeout(g.timer), (g.timer = null)),
            g.ready && g.node === listRef.current && g.node?.isConnected)
          ) {
            const ae = captureSidebarScroll(g.node);
            ae && ((g.record = ae), rememberScroll(scrollMemory, g.key, ae));
          }
          e && saveScrollMemory(scrollMemory, env);
        },
        recordScroll = () => {
          const e = scrollStateRef.current;
          if (!e.ready || e.key !== scrollKey || e.node !== listRef.current) return;
          const g = Math.max(0, e.node.scrollTop),
            record = e.record;
          (record && Math.abs(record.top - g) < 0.5) ||
            ((e.record = {
              top: g,
              anchors:
                record && Math.abs(record.top - g) <= e.node.clientHeight
                  ? record.anchors.map((le) => ({
                      id: le.id,
                      offset: le.offset + record.top - g,
                    }))
                  : [],
            }),
            rememberScroll(scrollMemory, e.key, e.record),
            e.timer !== null && clearTimeout(e.timer),
            (e.timer = setTimeout(() => {
              e.timer = null;
              saveScroll(true);
            }, 100)));
        },
        listShellRef = React.useRef(null),
        selectionLayerRef = React.useRef(null),
        selectionRef = React.useRef({
          list: null,
          id: null,
          animation: null,
          track: null,
          node: null,
        }),
        railMotionRef = React.useRef({
          rail: null,
          icons: new Map(),
          markAnim: null,
          markTrack: null,
          animations: new Set(),
        }),
        layoutRef = React.useRef(null),
        rowAnimationsRef = React.useRef(new Map()),
        entryTimersRef = React.useRef(new Map()),
        entryTokensRef = React.useRef(new WeakMap()),
        updateScrollEdges = () => {
          const list = listRef.current, shell = listShellRef.current;
          if (!list || !shell) return;
          const top = list.scrollTop;
          const remaining = list.scrollHeight - list.clientHeight - top;
          shell.toggleAttribute("data-csb-edge-top", top > 1);
          shell.toggleAttribute("data-csb-edge-bottom", remaining > 1);
        },
        cancelSelectionSlide = () => {
          const e = selectionRef.current;
          e.animation?.cancel();
          e.animation = null;
          e.track = null;
          e.node?.removeAttribute("data-csb-active-slide");
          e.node = null;
          selectionLayerRef.current && (selectionLayerRef.current.hidden = true);
        },
        restoreScroll = () => {
          const e = scrollStateRef.current,
            g = listRef.current;
          if (
            (e.timer !== null && (clearTimeout(e.timer), (e.timer = null)),
            collapsed || railOnly || !g || loadingSessions || !g.clientHeight)
          ) {
            e.ready && saveScrollMemory(scrollMemory, env);
            e.ready = false;
            e.node = null;
            return;
          }
          if (e.ready && e.key === scrollKey && e.node === g) return;
          const ae = e.key,
            ready = e.ready,
            Ie = scrollMemory.get(scrollKey);
          if (
            ((e.key = scrollKey),
            (e.node = g),
            (e.ready = true),
            restoreSidebarScroll(g, Ie),
            (e.record = captureSidebarScroll(g)),
            e.record && rememberScroll(scrollMemory, scrollKey, e.record),
            Ie && (revealedSessionRef.current = activeSessionId),
            ae !== scrollKey || !ready)
          ) {
            for (const Ve of rowAnimationsRef.current.values()) Ve.cancel();
            rowAnimationsRef.current.clear();
            layoutRef.current = null;
            cancelSelectionSlide();
          }
          updateScrollEdges();
        };
      React.useLayoutEffect(() => bindRailMotion(sidebarRef.current, env, motionScale, cse), []);
      React.useEffect(
        () =>
          mountTitlebarMark(doc, {
            path: CLAUDE_SPARK_PATH,
            viewBox: CLAUDE_SPARK_VIEWBOX,
          }),
        [],
      );
      const previewOpenRef = React.useRef(previewOpen);
      previewOpenRef.current = previewOpen;
      React.useEffect(
        () =>
          bindRailHoverPeek({
            nav: sidebarRef.current,
            env,
            clock,
            active: railOnly,
            isOpen: () => previewOpenRef.current,
            onOpen: () => {
              if (!previewOpenRef.current) togglePreview({ detail: 1 });
            },
            onClose: () => {
              if (previewOpenRef.current) closePreview();
            },
            getPopover: () => previewRef.current,
          }),
        [railOnly],
      );
      React.useLayoutEffect(restoreScroll, [scrollKey, collapsed, railOnly, loadingSessions]);
      React.useEffect(() => {
        const e = () => saveScroll(true),
          g = () => {
            doc.visibilityState === "hidden" && e();
          };
        return (
          env.addEventListener("pagehide", e),
          doc.addEventListener("visibilitychange", g),
          () => {
            const ae = scrollStateRef.current;
            ae.timer !== null && clearTimeout(ae.timer);
            saveScrollMemory(scrollMemory, env);
            env.removeEventListener("pagehide", e);
            doc.removeEventListener("visibilitychange", g);
          }
        );
      }, [scrollMemory]);
      const {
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
      } = useSidebarDrag({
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
        visibleCount: visibleRows.length,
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
      });
      useRowMotion({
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
      });
      useSelectionSlide({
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
      });
      useRailTransition({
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
      });
      useSidebarMotionCleanup({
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
      });
      useSidebarFocus({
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
      });
      const noticeKey = useListNotice((e) => e),
        deletionState = React.useSyncExternalStore(
          actions.deletionStatus.subscribe,
          actions.deletionStatus.getSnapshot,
        ),
        deletionHint = translate(
          deletionState === "checking"
            ? "deleteChecking"
            : deletionState === "archive-only"
              ? "deleteArchiveOnly"
              : "deleteUnavailable",
        ),
        pendingDelete = React.useSyncExternalStore(deleteSource.subscribe, deleteSource.getSnapshot),
        workspaceDialog = React.useSyncExternalStore(
          workspaceRequest.subscribe,
          workspaceRequest.getSnapshot,
        ),
        menuSource = actions.contextMenuSource() || emptyStore,
        menuOwner = React.useSyncExternalStore(menuSource.subscribe, menuSource.getSnapshot),
        instanceId = React.useId(),
        noSlot = () => false,
        hasLeading = !!(typeof useRowLeading == "function" ? useRowLeading : noSlot)((e) => e),
        hasTrailing = !!(typeof useRowTrailing == "function" ? useRowTrailing : noSlot)((e) => e),
        hasHover = useRowHover((e) => e),
        hasLegacyMenu = useLegacyMenu((e) => e),
        directoryPicker = useWorkspaceDirectory((e) => e),
        [directoryRequest, setDirectoryRequest] = React.useState(null),
        [directoryBusy, setDirectoryBusy] = React.useState(false),
        creatingWorkspaceRef = React.useRef(false),
        noticeText = typeof noticeKey == "string" ? translate(noticeKey) : null;
      React.useEffect(() => {
        if (noticeText === null) return;
        const timerId = setTimeout(() => {
          actions.clearListNotice();
        }, 3600);
        return () => clearTimeout(timerId);
      }, [noticeText, actions]);
      const [menuSession, setMenuSession] = React.useState(null),
        menuRef = React.useRef(null),
        menuTriggerRef = React.useRef(null),
        closeMenu = (e = false) => {
          setMenuSession(null);
          const g = menuTriggerRef.current;
          e && g?.isConnected && g.focus();
        };
      const {
        beginRename_private: beginRename,
        focusRow_private: focusRow,
        cancelRename_private: cancelRename,
        submitRename_private: submitRename,
      } = useSessionRename({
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
      });
      const sessionMenuKey = (e) => instanceId + ":session:" + e,
        workspaceMenuKey = (e) => instanceId + ":workspace:" + e,
        openRowMenu = (e, g, ae, le) => {
          hideInfo();
          cancelSelectionSlide();
          const Ie = {
            kind: "session",
            value: {
              sessionId: g.id,
              displayTitle: g.title,
            },
          };
          if (menuSource !== emptyStore && actions.openNativeMenu(Ie, e, sessionMenuKey(g.id), le)) {
            setMenuSession(null);
            return;
          }
          const bounds = e.getBoundingClientRect(),
            lt = env.innerHeight - bounds.bottom,
            nt = bounds.top,
            ht = lt < 240 && nt > lt;
          menuTriggerRef.current = e;
          const Nt = le?.y ?? (ht ? bounds.top - 4 : bounds.bottom + 4);
          setMenuSession({
            id: g.id,
            title: g.title,
            pinned: g.isPinned,
            archived: g.isArchived === true,
            x: Math.min(env.innerWidth - 8, Math.max(212, le?.x ?? bounds.right)),
            y: Nt,
            maxHeight: Math.max(0, (ht ? Nt : env.innerHeight - Nt) - 8),
            up: ht,
            focusFirst: ae === true,
          });
        },
        openWorkspaceMenu = (e, g, ae) => {
          hideInfo();
          closeMenu();
          const le = g.workspace.workspaceId ?? g.workspace.id,
            Ie = {
              workspaceId: le,
              displayTitle: g.label,
              path: g.workspace.path,
            };
          // RC2 owns the project editor, including additional working directories.
          if (g.workspace.defaultEnvironmentId && actions.openNativeMenu(
            { kind: "workspace", value: Ie }, e, workspaceMenuKey(le), ae,
          )) return;
          actions.openNativeMenu(
            {
              kind: SIDEBAR_WORKSPACE_MENU,
              value: Ie,
            },
            e,
            workspaceMenuKey(le),
            ae,
          ) || setNotice(translate("actionFailed"));
        };
      React.useEffect(() => {
        if (menuSession === null) return;
        const e = (le) => {
            const target = le.target;
            menuRef.current?.contains(target) ||
              target?.closest?.("[data-csb-menu-btn]") ||
              setMenuSession(null);
          },
          g = (le) => {
            le.key !== "Escape" || isComposing(le) || (le.stopPropagation(), closeMenu(true));
          },
          ae = () => {
            setMenuSession(null);
          };
        return (
          doc.addEventListener("pointerdown", e, true),
          doc.addEventListener("keydown", g, true),
          env.addEventListener("resize", ae),
          () => {
            doc.removeEventListener("pointerdown", e, true);
            doc.removeEventListener("keydown", g, true);
            env.removeEventListener("resize", ae);
          }
        );
      }, [menuSession]);
      React.useEffect(() => {
        menuSession === null ||
          !menuSession.focusFirst ||
          !menuRef.current ||
          menuRef.current.querySelector('[role="menuitem"]:not([disabled],[aria-disabled="true"])')?.focus();
      }, [menuSession]);
      React.useEffect(() => {
        if (menuSession === null) return;
        const e = visibleById.get(menuSession.id);
        (collapsed ||
          !e ||
          pendingDelete ||
          selectMode ||
          e.isPinned !== menuSession.pinned ||
          e.isArchived !== menuSession.archived) &&
          closeMenu(false);
      }, [collapsed, menuSession, visibleById, pendingDelete, selectMode]);
      React.useEffect(() => {
        pendingDelete && (hideInfo(), closePreview(), cancelDrag(), cancelSelectionSlide());
      }, [pendingDelete]);
      React.useEffect(() => {
        !loadingSessions &&
          rename &&
          !renamePendingRef.current &&
          !visibleById.has(rename.id) &&
          setRename(null);
      }, [loadingSessions, visibleById, rename]);
      const newSession = () => {
          setNotice(null);
          actions.newSession();
        },
        newWorkspaceSession = (e) => {
          actions.canWorkspace(e, "session/create", "startSession")
            ? actions.newSession(e)
            : setNotice(translate("actionFailed"));
        },
        onWorkspaceCreated = (e) => {
          const g = e?.workspaceId ?? e?.id;
          typeof g == "string" &&
            g &&
            actions.newSession(g, {
              clearPreviousDraft: false,
            });
        },
        adoptWorkspace = async (path, fromPicker = false) => {
          if (creatingWorkspaceRef.current || workspaceDialog || !!directoryRequest !== fromPicker || batchBusy) return false;
          creatingWorkspaceRef.current = true;
          setDirectoryBusy(true);
          try {
            const created = await actions.createWorkspace(path);
            if (!mountedRef.current) return false;
            onWorkspaceCreated(created);
            return true;
          } catch (error) {
            if (mountedRef.current) {
              if (fromPicker) workspaceRequest.set({ action: "add", trigger: directoryRequest.trigger, path });
              setNotice(error instanceof Error ? error.message : translate("actionFailed"));
            }
            return false;
          } finally {
            creatingWorkspaceRef.current = false;
            if (mountedRef.current) {
              setDirectoryRequest(null);
              setDirectoryBusy(false);
            }
          }
        },
        addWorkspace = (e) => {
          if (workspaceDialog || directoryRequest || creatingWorkspaceRef.current) return;
          hideInfo();
          closeMenu();
          const currentTarget = e.currentTarget;
          directoryPicker
            ? setDirectoryRequest({
                trigger: currentTarget,
              })
            : workspaceRequest.set({
                action: "add",
                trigger: currentTarget,
              });
        },
        directoryDialog = directoryPicker
          ? renderSlot("sidebar.workspaces.directoryFlow", {
              open: !!directoryRequest,
              busy: directoryBusy,
              onCancel: () => {
                creatingWorkspaceRef.current || setDirectoryRequest(null);
              },
              onError: (e) => {
                setDirectoryRequest(null);
                workspaceRequest.set({
                  action: "add",
                  trigger: directoryRequest?.trigger,
                });
                setNotice(typeof e == "string" && e ? e : translate("actionFailed"));
              },
              onPicked: path => adoptWorkspace(path, true),
            })
          : null,
        openSession = (e) => {
          setNotice(null);
          actions.openSession(e);
        },
        switchSidebar = (e) => {
          saveScroll(true);
          setFocusRequest(e);
          actions.toggleSidebar();
        },
        renderPanel = (e, g, ae) =>
          createElement(
            "button",
            {
              key: e.id,
              type: "button",
              className:
                (ae === "rail" ? "csb-rail-btn" : "csb-panel-row") +
                (activePanelId === e.id ? " is-active" : ""),
              title: e.label,
              "aria-label": e.label,
              "aria-current": activePanelId === e.id ? "page" : undefined,
              onClick: () => {
                const le = actions.togglePanel(e.id, activePanelId === e.id);
                setNotice(le ? null : translate("panelUnavailable"));
              },
            },
            createElement(
              "span",
              {
                className: "csb-icon-slot",
              },
              panelGlyph(e.label, g) ||
                renderSlot(
                  "sidebar.panellist",
                  {
                    size: g,
                    active: activePanelId === e.id,
                  },
                  {
                    only: e.id,
                    fallback: createElement(DotIcon, {
                      size: g,
                    }),
                  },
                ),
            ),
            ae === "rail"
              ? null
              : createElement(
                  "span",
                  {
                    className: "csb-panel-label",
                  },
                  e.label,
                ),
          ),
        footer = renderSidebarFooter({
          createElement,
          railOnly,
          archivedSet,
          showArchived,
          batchBusy,
          saveScroll,
          setArchiveFilter,
          ArchiveIcon,
          translate,
          notice,
          exitRefs,
          renderSlot,
        }),
        openSearch = () => {
          setSearchOpen(true);
          nextFrame(() => {
            searchRef.current?.focus();
          });
        },
        closeSearch = (e = false) => {
          searchText !== "" && (saveScroll(true), setSearchText(""));
          setSearchOpen(false);
          e &&
            nextFrame(() => {
              searchTriggerRef.current?.focus({
                preventScroll: true,
              });
            });
        },
        shortcutService = actions.shortcutService(),
        shortcutCatalog = shortcutService?.catalog || emptyStore,
        shortcuts = React.useSyncExternalStore(shortcutCatalog.subscribe, shortcutCatalog.getSnapshot),
        searchShortcut = shortcuts?.find((e) => e.id === "session.search"),
        workspaceShortcut = shortcuts?.find((e) => e.id === "workspace.add"),
        shortcutHandlerRef = React.useRef(null);
      React.useEffect(
        () => shortcutService?.observeFixedInput?.((e) => shortcutHandlerRef.current?.(e)),
        [shortcutService],
      );
      shortcutHandlerRef.current = (e) => {
        if (e.type !== "keydown" || batchBusy || workspaceDialog || directoryRequest || hasOverlay()) return;
        const { gesture, context } = e;
        if (
          gesture.defaultPrevented ||
          gesture.composing ||
          gesture.repeat ||
          context.region === "terminal" ||
          (context.modal !== null && context.modal !== "sidebar")
        )
          return;
        const le = (Ie) => {
          const Ve = Ie?.binding;
          return !Ve || Ie.issue
            ? false
            : ((Ve.code === gesture.code && Ve.secondCode === gesture.secondCode) ||
                (Ve.secondCode === gesture.code && Ve.code === gesture.secondCode)) &&
                ["control", "alt", "shift", "meta"].every((nt) => Ve.modifiers.includes(nt) === gesture[nt]);
        };
        le(searchShortcut)
          ? (e.consume(), railOnly ? (setPendingSearch(true), actions.toggleSidebar()) : openSearch())
          : le(workspaceShortcut) &&
            actions.canAddWorkspace() &&
            (e.consume(),
            addWorkspace({
              currentTarget: addWorkspaceRef.current,
            }));
      };
      const showSearch = searchOpen || searchText !== "",
        searchField = createElement(
          "div",
          {
            className: "csb-search-wrap",
            "aria-hidden": !showSearch,
          },
          createElement(
            "div",
            {
              className: "csb-search",
            },
            sharedIcon("search", SearchIcon, 14),
            createElement("input", {
              ref: searchRef,
              className: "csb-search-input",
              type: "search",
              value: searchText,
              maxLength: 500,
              disabled: batchBusy,
              tabIndex: showSearch ? 0 : -1,
              placeholder: translate("searchPlaceholder"),
              "aria-label": translate("searchPlaceholder"),
              spellCheck: false,
              autoComplete: "off",
              onChange: (e) => {
                !!e.target.value.trim() != !!searchTerm && saveScroll(true);
                setSearchText(e.target.value.replaceAll("\0", ""));
              },
              onBlur: () => {
                searchText === "" && setSearchOpen(false);
              },
              onKeyDown: (e) => {
                isComposing(e) ||
                  e.key !== "Escape" ||
                  (e.stopPropagation(),
                  e.currentTarget.value !== "" ? (saveScroll(true), setSearchText("")) : closeSearch(true));
              },
            }),
            createElement(
              "button",
              {
                type: "button",
                className: "csb-search-clear",
                disabled: batchBusy,
                tabIndex: showSearch ? 0 : -1,
                title: translate("clear"),
                "aria-label": translate("clear"),
                onMouseDown: (event) => {
                  event.preventDefault();
                },
                onClick: () => {
                  searchText !== ""
                    ? (saveScroll(true), setSearchText(""), searchRef.current?.focus())
                    : closeSearch(true);
                },
              },
              createElement(CloseIcon, {
                size: 13,
              }),
            ),
          ),
        ),
        isChinese = translate("groupToday") === "今天",
        dateLocale = isChinese ? "zh-CN" : "en",
        shortDateFormat = React.useMemo(
          () =>
            new Intl.DateTimeFormat(dateLocale, {
              month: "short",
              day: "numeric",
            }),
          [dateLocale],
        ),
        fullDateFormat = React.useMemo(
          () =>
            new Intl.DateTimeFormat(dateLocale, {
              year: "numeric",
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }),
          [dateLocale],
        ),
        relativeTime = (e) => {
          const g = Math.max(0, now - e);
          return g < 6e4
            ? isChinese
              ? "刚刚"
              : "Now"
            : g < 36e5
              ? Math.floor(g / 6e4) + (isChinese ? " 分" : "m")
              : g < 864e5
                ? Math.floor(g / 36e5) + (isChinese ? " 时" : "h")
                : g < 7 * 864e5
                  ? Math.floor(g / 864e5) + (isChinese ? " 天" : "d")
                  : shortDateFormat.format(e);
        },
        fullDate = (e) => fullDateFormat.format(e),
        sectionHeader = createElement(
          "div",
          {
            className: "csb-section-head" + (showSearch ? " is-searching" : ""),
          },
          createElement(
            "div",
            {
              key: "bar",
              className: "csb-section-bar",
              "aria-hidden": showSearch,
            },
            createElement(
              "h2",
              {
                key: "heading",
                className: "csb-workspace-heading",
              },
              translate("workspace"),
            ),
            createElement(
              "div",
              {
                key: "actions",
                className: "csb-section-actions",
              },
              createElement(
                "button",
                {
                  ref: searchTriggerRef,
                  type: "button",
                  className: "csb-sec-btn",
                  tabIndex: showSearch ? -1 : 0,
                  title: translate("searchPlaceholder"),
                  "aria-label": translate("searchPlaceholder"),
                  "aria-keyshortcuts": searchShortcut?.aria,
                  disabled: batchBusy,
                  onClick: openSearch,
                },
                sharedIcon("search", SearchIcon, 15),
              ),
              panels
                ? createElement(panels.ViewOptions, {
                    t: translate,
                    view,
                    order: orderBy,
                    archive: archiveFilter,
                    density,
                    counts: loadingSessions ? null : counts,
                    selectMode,
                    disabled: batchBusy || showSearch,
                    onReset: () => {
                      saveScroll(true);
                      hideInfo();
                      cancelDrag();
                      setView("projects");
                      setOrderBy("recent");
                      setArchiveFilter("hide");
                      setDensity("standard");
                      setWorkspaceFilter("all");
                      setFolds(new Set());
                    },
                    onPick: (e, g) => {
                      if (e === "density") {
                        hideInfo();
                        cancelDrag();
                        g !== density && setDensity(g);
                        return;
                      }
                      ({
                        view,
                        order: orderBy,
                        archive: archiveFilter,
                      })[e] !== g &&
                        (saveScroll(true),
                        e === "view" ? setView(g) : e === "order" ? setOrderBy(g) : setArchiveFilter(g));
                    },
                    onToggleBatch: () => {
                      hideInfo();
                      closeMenu(false);
                      !rename?.busy &&
                        (cancelDrag(),
                        setRename(null),
                        setSelectMode((e) => !e),
                        setSelection(new Set()),
                        setBatchRequest(null));
                    },
                  })
                : null,
              actions.canAddWorkspace()
                ? createElement(
                    "button",
                    {
                      ref: addWorkspaceRef,
                      type: "button",
                      className: "csb-sec-btn csb-add-workspace",
                      tabIndex: showSearch ? -1 : 0,
                      title: translate("addWorkspace"),
                      "aria-label": translate("addWorkspace"),
                      "aria-haspopup": "dialog",
                      "aria-expanded": !!(directoryRequest || workspaceDialog?.action === "add"),
                      "aria-keyshortcuts": workspaceShortcut?.aria,
                      disabled: batchBusy || directoryBusy || !!(workspaceDialog || directoryRequest),
                      onClick: addWorkspace,
                    },
                    glyph("folder-plus", 15, "add-workspace"),
                  )
                : null,
              renderSlot("sidebar.workspaces.header.action", {
                busy: showSearch || batchBusy || directoryBusy || !!(workspaceDialog || directoryRequest),
                addWorkspace: path => adoptWorkspace(path),
              }),
            ),
          ),
          searchField,
        ),
        workspaceBar =
          workspaceByKey.size > 1 || effectiveFilter !== "all"
            ? createElement(
                "div",
                {
                  className: "csb-tools csb-ws-bar",
                },
                createElement(
                  "select",
                  {
                    className: "csb-workspace-select",
                    value: effectiveFilter,
                    title: translate("filterWorkspace"),
                    "aria-label": translate("filterWorkspace"),
                    disabled: batchBusy,
                    onChange: (e) => {
                      saveScroll(true);
                      setWorkspaceFilter(e.target.value);
                    },
                  },
                  createElement(
                    "option",
                    {
                      value: "all",
                    },
                    translate("allWorkspaces"),
                  ),
                  ...[...workspaceByKey].map(([e, { label: g }]) =>
                    createElement(
                      "option",
                      {
                        key: e,
                        value: e,
                      },
                      g,
                    ),
                  ),
                  createElement(
                    "option",
                    {
                      value: "ungrouped",
                    },
                    translate("ungrouped"),
                  ),
                ),
              )
            : null,
        batchBar = renderBatchBar({
          actions,
          selectMode,
          createElement,
          exitRefs,
          batchBusy,
          translate,
          selectedIds,
          setSelection,
          visibleRows,
          setBatchRequest,
          batchRequest,
          batchLabels,
          canBatch,
          visibleById,
          activeSessionId,
          confirmBatch,
          batchOptions,
          deletionState,
          deletionHint,
        });
      const { renderRow_private: renderRow, renderGroup_private: renderGroup } = createRowRenderers({
        isComposing,
        isActiveStatusKind,
        sidebarStatusLabel,
        createElement,
        glyph,
        PlusIcon,
        FolderIcon,
        PinIcon,
        ProjectFolderIcon,
        ProjectChevron,
        ArchiveIcon,
        RestoreIcon,
        GripIcon,
        MoreIcon,
        SessionStatusGlyph,
        collapsed,
        renderSlot,
        translate,
        actions,
        activePanelId,
        workspaceOrder,
        setWorkspaceOrder,
        folds,
        setFolds,
        selectMode,
        selection,
        setBatchRequest,
        batchBusy,
        rename,
        setRename,
        renameInputRef,
        manualDragRef,
        dragIdRef,
        dragStateRef,
        dropTarget,
        setDropTarget,
        infoRow,
        infoPanelRef,
        hideInfo,
        scheduleHideInfo,
        scheduleInfo,
        activeSessionId,
        searchTerm,
        highlightMatch,
        toggleSelection,
        canReorder,
        manualReorder,
        reorderSession,
        reorderPin,
        cancelDrag,
        beginDrag,
        pendingDelete,
        menuOwner,
        hasLeading,
        hasTrailing,
        menuSession,
        closeMenu,
        beginRename,
        focusRow,
        cancelRename,
        submitRename,
        sessionMenuKey,
        workspaceMenuKey,
        openRowMenu,
        openWorkspaceMenu,
        newWorkspaceSession,
        openSession,
        relativeTime,
        fullDate,
      });
      const navigation = renderNavigation({
        CLAUDE_SPARK_PATH,
        CLAUDE_SPARK_VIEWBOX,
        createElement,
        sharedIcon,
        opticalIcon,
        PlusIcon,
        NewChatIcon,
        SearchIcon,
        RecentIcon,
        MarkIcon,
        renderSlot,
        translate,
        actions,
        railOnly,
        panelsSnapshot,
        previewTriggerRef,
        previewOpen,
        expandButtonRef,
        collapseButtonRef,
        searchText,
        setPendingSearch,
        archiveFilter,
        folds,
        hideInfo,
        togglePreview,
        loadingSessions,
        searchTerm,
        effectiveFilter,
        filteredRows,
        content,
        groups,
        listRef,
        recordScroll,
        listShellRef,
        selectionLayerRef,
        updateScrollEdges,
        cancelSelectionSlide,
        dragOver,
        dropPinned,
        dragLeave,
        navigateList,
        noticeKey,
        noticeText,
        closeMenu,
        newSession,
        switchSidebar,
        renderPanel,
        searchShortcut,
        sectionHeader,
        workspaceBar,
        batchBar,
        renderRow,
        renderGroup,
      });
      const {
        sessionMenu_private: sessionMenu,
        sessionInfo_private: sessionInfo,
        recentPreview_private: recentPreview,
      } = renderOverlays({
        isComposing,
        isActiveStatusKind,
        sidebarStatusLabel,
        getSessions,
        createElement,
        doc,
        shortcutKeys,
        CloseIcon,
        PinIcon,
        RecentIcon,
        RenameIcon,
        CopyIcon,
        ArchiveIcon,
        RestoreIcon,
        MoreIcon,
        BranchIcon,
        SessionStatusGlyph,
        TrashIcon,
        collapsed,
        renderSlot,
        translate,
        actions,
        requestSessionRename,
        railOnly,
        activePanelId,
        previewRef,
        previewOpen,
        previewBounds,
        selectMode,
        infoRow,
        infoTimerRef,
        exitRefs,
        scheduleHideInfo,
        closePreview,
        activeSessionId,
        loadingSessions,
        recentRows,
        visibleById,
        deletionState,
        deletionHint,
        pendingDelete,
        menuOwner,
        hasHover,
        hasLegacyMenu,
        menuSession,
        menuRef,
        menuTriggerRef,
        closeMenu,
        beginRename,
        openSession,
        relativeTime,
        fullDate,
      });
      return createElement(
        "nav",
        {
          ref: sidebarRef,
          className: "csb" + (railOnly ? " csb-rail" : " csb-expanded"),
          "data-csb-v2": "",
          "data-csb-density": density,
          "data-codex-sidebar": railOnly ? "rail" : "expanded",
          "aria-label": translate("appName"),
        },
        navigation,
        footer,
        sessionMenu,
        sessionInfo,
        recentPreview,
        directoryDialog,
        workspaceDialog && panels
          ? createElement(panels.WorkspaceDialog, {
              key: workspaceDialog.action + ":" + (workspaceDialog.workspaceId || ""),
              request: workspaceDialog,
              actions,
              t: translate,
              onSettle: () => workspaceRequest.set(null),
              onCreated: onWorkspaceCreated,
            })
          : null,
        pendingDelete
          ? createElement(DeleteSessionDialog, {
              key: pendingDelete.id,
              pending: pendingDelete,
              t: translate,
              actions,
            })
          : null,
      );
    }
    // Leaf module: the rail's leading buttons, see components/leadingControls.js.
    const LeadingControls = createLeadingControls({
      createElement,
      doc,
      env: cse?.frames?.sidebar ?? env,
      MarkIcon,
      PlusIcon,
    });
    return {
      CodexSidebar,
      LeadingControls,
    };
  }
  return {
    createSidebarComponents,
  };
}
