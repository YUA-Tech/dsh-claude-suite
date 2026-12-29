export default function initHistory(cseModule, selectorsModule, domBusModule, domIndexModule) {
  const { nodesMatchSelector } = selectorsModule,
    { MUTATION_ATTR, MUTATION_CHILD } = cseModule,
    { drainObserverRecords } = domBusModule,
    { createDomIndex } = domIndexModule,
    ROW_SELECTOR =
      '[data-chat-flow-key][data-chat-turn]:is([data-chat-flow-kind="user"], [data-chat-flow-kind="assistant-step"][data-chat-group-part="response"])',
    SCROLL_SELECTOR = "#root [data-conversation-scroll]",
    LOADING_SELECTOR = '[data-chat-history="loading"], [data-chat-history="processing"]',
    BUSY_SELECTOR =
      '[data-chat-running]:not([data-chat-running="false"]), [data-chat-motion], ' +
      LOADING_SELECTOR +
      ", [data-pending-steering], [data-submission-echo]",
    HIDDEN_SELECTOR =
      '[hidden], [aria-hidden="true"], [data-turn-process-hidden], [data-turn-process-member], [data-claude-ghost], [data-csu-closing]',
    INTERACTIVE_SELECTOR =
      'details, img, picture, video, audio, iframe, canvas, object, embed, input, textarea, select, [contenteditable]:not([contenteditable="false" i]), [data-pending-steering], [data-submission-echo], [role="dialog"], [role="menu"]',
    STRUCTURE_SELECTOR =
      '[data-chat-flow], [data-slot="conversation.chat.flow"], [data-conversation-scroll], [data-chat-flow-key][data-chat-turn]',
    MAX_ROWS = 2e3,
    MEASURED_ATTR = "data-cse-history-measured",
    INTRINSIC_PROP = "--cse-history-block",
    TURN_ID = /^\d+$/,
    INDEX_ATTRS = new Set([
      "data-chat-flow",
      "data-slot",
      "data-conversation-scroll",
      "data-chat-flow-key",
      "data-chat-turn",
      "data-chat-flow-kind",
      "data-chat-group-part",
      "hidden",
      "aria-hidden",
      "data-turn-process-hidden",
      "data-turn-process-member",
      "data-claude-ghost",
      "data-csu-closing",
    ]),
    SCOPE_ATTRS = new Set([
      "data-conversation-scroll",
      "hidden",
      "aria-hidden",
      "data-claude-ghost",
      "data-csu-closing",
      "data-turn-process-hidden",
      "data-turn-process-member",
    ]),
    GLOBAL_ATTRS = new Set([
      "data-dockkit-pane-active",
      "data-conversation-session",
      "hidden",
      "aria-hidden",
      "data-conversation-scroll",
      "data-turn-process-hidden",
      "data-turn-process-member",
      "data-claude-ghost",
      "data-csu-closing",
    ]),
    LAYOUT_TYPES = new Set(["block", "flex", "grid", "flow-root"]),
    PRESENTATION_ATTRS = new Set(["style", "class"]),
    OBSERVED_ATTRS = [
      "data-chat-running",
      "data-chat-flow",
      "data-slot",
      "data-conversation-scroll",
      "data-claude-ghost",
      "data-csu-closing",
      "data-chat-flow-key",
      "data-chat-turn",
      "data-chat-flow-kind",
      "data-chat-group-part",
      "hidden",
      "aria-hidden",
      "data-turn-process-hidden",
      "data-turn-process-member",
      "open",
      "class",
      "style",
      "data-chat-motion",
      "data-chat-history",
      "data-pending-steering",
      "data-submission-echo",
      "role",
      "contenteditable",
    ];
  function changedSubtree(v, r) {
    return v.type !== "childList"
      ? !1
      : nodesMatchSelector(v.addedNodes, r) || nodesMatchSelector(v.removedNodes, r);
  }
  function installHistoryLayout(env, cse, subscribeDom, preferences, stream = null, spatial = null) {
    const document = env.document,
      resources = cse.resources.scope();
    let disposed = !1,
      themeObserver = null,
      scroller = null,
      scanTask = 0,
      rowObserver = null,
      mutationObserver = null,
      widthObserver = null,
      unsubscribeDom = null,
      historyStyle = null,
      lastWidth = null,
      measureTask = 0,
      scanRows = null,
      cursor = 0,
      protectedTurn = -1,
      observingText = !1,
      handleMutations = null,
      layoutKey = null;
    // Dirty turns share the same bounded measurement queue as the initial scan.
    // Do not revisit thousands of settled siblings when one response changes.
    const dirty = new Set();
    let settledIndex = null;
    const measurements = new Map(),
      pendingSizes = new Set(),
      scopeIndex = createDomIndex((Ce) =>
        cse.countLayout(Ce === "hit" ? "layoutScopeHits" : "layoutScopeBuilds"),
      ),
      rowIndex = createDomIndex((Ce) =>
        cse.countLayout(Ce === "hit" ? "layoutIndexHits" : "layoutIndexBuilds"),
      ),
      supported = () =>
        !!(
          env.CSS?.supports?.("content-visibility", "auto") &&
          env.CSS?.supports?.("contain-intrinsic-block-size", "auto 100px") &&
          env.ResizeObserver &&
          env.MutationObserver
        ),
      guard = cse.guard.boundary("history", () => resources.dispose()),
      enabled = () => {
        if (guard.failed || disposed || !cse.enabled()) return false;
        const mode = preferences().historyLayout;
        return (mode === true || mode === "auto") && supported();
      };
    function cancelBatch() {
      (measureTask && cse.cancel(measureTask), (measureTask = 0), (scanRows = null), (cursor = 0));
    }
    let paused = !1;
    function invalidateRows(Ce = !1) {
      settledIndex = null;
      dirty.clear();
      ((paused = !1), rowIndex.clear(), Ce && (protectedTurn = -1), cancelBatch());
    }
    function invalidateScope() {
      (scopeIndex.clear(), invalidateRows(!0));
    }
    function releaseRow(row) {
      const measurement = measurements.get(row);
      if (measurement) {
        pendingSizes.delete(row);
        measurements.delete(row);
        try {
          rowObserver?.unobserve(row);
        } finally {
          if (measurement.value) {
            try {
              row.getAttribute(MEASURED_ATTR) === "1" && row.removeAttribute(MEASURED_ATTR);
            } finally {
              row.style.getPropertyValue(INTRINSIC_PROP) === measurement.value &&
                !row.style.getPropertyPriority(INTRINSIC_PROP) &&
                row.style.removeProperty(INTRINSIC_PROP);
            }
            cse.countLayout("layoutInvalidated");
          }
        }
      }
    }
    function cleanupAll(Ce) {
      let E,
        k = !1;
      for (const oe of Ce)
        try {
          oe();
        } catch (error) {
          k || ((k = !0), (E = error));
        }
      if (k) throw E;
    }
    function clearRows() {
      dirty.clear();
      settledIndex = null;
      cancelBatch();
      let Ce = !1,
        E;
      for (const k of [...measurements.keys()])
        try {
          releaseRow(k);
        } catch (error) {
          Ce || ((Ce = !0), (E = error));
        }
      if (Ce) throw E;
    }
    function detachScroller() {
      rowIndex.clear();
      try {
        cleanupAll([
          clearRows,
          () => rowObserver?.disconnect(),
          () => mutationObserver?.disconnect(),
          () => widthObserver?.disconnect(),
        ]);
      } finally {
        ((rowObserver = mutationObserver = widthObserver = null),
          (observingText = !1),
          (handleMutations = null),
          (scroller = null),
          (lastWidth = null));
      }
    }
    function deactivate() {
      parked = false;
      resetMarkers();
      (scanTask && cse.cancel(scanTask), (scanTask = 0));
      const Ce = unsubscribeDom,
        E = historyStyle,
        k = themeObserver;
      ((unsubscribeDom = historyStyle = themeObserver = null),
        cleanupAll([
          invalidateScope,
          detachScroller,
          () => Ce?.(),
          () => E?.remove(),
          () => k?.disconnect(),
        ]));
    }
    function runGuarded(Ce, E) {
      return guard.run(() => {
        try {
          return Ce();
        } catch (error) {
          throw (cse.countLayout("layoutErrors"), error);
        }
      }, E);
    }
    // Park work at the source. Only the matching viewport, pressure recovery
    // or visibility restoration can wake it; no retry frames during a fling.
    let parked = false;
    function sliding() {
      // A rail slide uses WAAPI and disables the host grid transition, but the
      // host still keeps data-animating set until its 600 ms fallback timer
      // fires. Do not stay parked after cs-rail-slide-end waiting for that flag:
      // once the suite manages the frame, data-animating no longer means that
      // a host transition is actually running.
      if (
        scroller?.closest?.(
          '[data-cs-rail-managed]:is([data-cs-rail-slide],[data-dragging]),[class*="_frame"]:is([data-cs-rail-slide],[data-dragging])',
        )
      )
        return true;
      const animating = scroller?.closest?.('[class*="_frame"][data-animating]');
      return !!animating && animating.hasAttribute?.("data-cs-rail-managed") !== true;
    }
    function busy() {
      return (
        cse.paused?.() || document.hidden ||
        document.visibilityState === "hidden" ||
        sliding() ||
        (spatial?.onScrollIdle && spatial.isScrollingFast(scroller)) ||
        (cse.motion?.onPressure && cse.motion.pressure() >= 2)
      );
    }
    function resume() {
      if (parked && enabled() && !busy()) {
        parked = false;
        if (scanRows && !measureTask) measureTask = cse.schedule(() => runGuarded(measureBatch), "low");
        else scheduleScan();
      }
    }
    function scheduleScan() {
      if (!enabled()) return;
      if (busy()) {
        cancelBatch();
        parked = true;
        return;
      }
      !scanTask &&
        (scanTask = cse.schedule(() => {
          ((scanTask = 0), runGuarded(scanViewport));
        }));
    }
    function belongsToScroller(row) {
      return (
        row.isConnected &&
        scroller?.contains(row) &&
        row.closest("[data-conversation-scroll]") === scroller &&
        row.matches(ROW_SELECTOR) &&
        row.parentElement?.matches('[data-chat-flow], [data-slot="conversation.chat.flow"]') &&
        !!row.closest("[data-chat-flow]") &&
        !row.closest(HIDDEN_SELECTOR)
      );
    }
    function turnNumber(row) {
      const attribute = row.getAttribute("data-chat-turn");
      if (!attribute || !TURN_ID.test(attribute)) return -1;
      const turn = Number(attribute);
      return Number.isSafeInteger(turn) && turn >= 0 ? turn : -1;
    }
    function interactive(row) {
      return (
        row.isContentEditable ||
        row.matches(INTERACTIVE_SELECTOR) ||
        !!row.querySelector(INTERACTIVE_SELECTOR)
      );
    }
    function collapsingMargins(row, rootStyle) {
      for (const [E, k] of [
        ["Top", "firstElementChild"],
        ["Bottom", "lastElementChild"],
      ]) {
        let oe = row;
        for (let index = 0; oe && index < 5; index++) {
          const ee = index ? env.getComputedStyle(oe) : rootStyle;
          if (index && parseFloat(ee["margin" + E]) > 0) return !0;
          if (
            ee.display !== "block" ||
            parseFloat(ee["padding" + E]) > 0 ||
            parseFloat(ee["border" + E + "Width"]) > 0
          )
            break;
          oe = oe[k];
        }
      }
      return !1;
    }
    function eligible(row) {
      const turn = turnNumber(row);
      return turn >= 0 && turn < protectedTurn && belongsToScroller(row) && !row.isContentEditable;
    }
    // The observer below covers every descendant marker in J and m.
    // Cache only descendant probes, never a live stream or ancestor state.
    let loading, running;
    function resetMarkers() {
      loading = running = undefined;
    }
    const historyLoading = () =>
        !!scroller?.closest(LOADING_SELECTOR) || (loading ??= !!scroller?.querySelector(LOADING_SELECTOR)),
      streamBusy = () =>
        !!stream?.isStreaming?.() ||
        !!scroller?.closest(BUSY_SELECTOR) ||
        (running ??= !!scroller?.querySelector(BUSY_SELECTOR));
    function observeText(enableText) {
      !mutationObserver ||
        !scroller?.isConnected ||
        observingText === enableText ||
        (handleMutations && drainObserverRecords(mutationObserver, handleMutations),
        mutationObserver.observe(scroller, {
          subtree: !0,
          childList: !0,
          characterData: enableText,
          attributes: !0,
          attributeFilter: OBSERVED_ATTRS,
        }),
        (observingText = enableText));
    }
    function pauseForStream() {
      if ((cancelBatch(), observeText(!1), !paused)) {
        paused = !0;
        // Measured rows have no active ResizeObserver. Edits invalidate them
        // locally. Only in-flight measurements need to be stopped on a new turn.
        for (const row of pendingSizes) {
          if (row.isConnected) dirty.add(row);
          releaseRow(row);
        }
      }
    }
    function measureBatch() {
      measureTask = 0;
      if (busy()) {
        parked = true;
        return;
      }
      if (!enabled() || !scroller?.isConnected || historyLoading()) {
        clearRows();
        return;
      }
      if (streamBusy()) {
        pauseForStream();
        return;
      }
      if (!scanRows && !dirty.size) return;
      const now = env.performance.now();
      let admitted = 0,
        checked = 0;
      for (
        ;
        (dirty.size || (scanRows && cursor < scanRows.length)) &&
        measurements.size < MAX_ROWS &&
        admitted < 24 &&
        checked < 96 &&
        !(checked > 0 && checked % 4 === 0 && env.performance.now() - now >= 2);

      ) {
        const oe = dirty.size ? dirty.values().next().value : scanRows[cursor++];
        dirty.delete(oe);
        (checked++,
          !(
            measurements.has(oe) ||
            !eligible(oe) ||
            interactive(oe) ||
            oe.hasAttribute(MEASURED_ATTR) ||
            oe.style.getPropertyValue(INTRINSIC_PROP)
          ) &&
            (measurements.set(oe, {
              value: null,
            }),
            pendingSizes.add(oe),
            rowObserver.observe(oe),
            admitted++));
      }
      (dirty.size || (scanRows && cursor < scanRows.length)) && measurements.size < MAX_ROWS
        ? (measureTask = cse.schedule(() => runGuarded(measureBatch), "low"))
        : finishScan();
    }
    function finishScan() {
      if (scanRows) settledIndex = scanRows;
      dirty.clear();
      cancelBatch();
      observeText(measurements.size > 0 && !streamBusy());
    }
    function attachScroller(nextScroller) {
      resetMarkers();
      ((scroller = nextScroller),
        (observingText = !1),
        (rowObserver = resources.observer(env.ResizeObserver, (E) =>
          runGuarded(() => {
            if (!enabled() || !scroller?.isConnected || historyLoading()) {
              clearRows();
              return;
            }
            if (streamBusy()) {
              pauseForStream();
              return;
            }
            if (busy()) {
              // A fling can start between observe() and the first size delivery.
              // Return these few observations to the queue without reading style.
              for (const { target } of E) {
                if (measurements.has(target) && !measurements.get(target).value) {
                  releaseRow(target);
                  if (target.isConnected) dirty.add(target);
                }
              }
              parked = true;
              return;
            }
            const k = [];
            for (const oe of E) {
              const target = oe.target,
                ee = measurements.get(target);
              if (!ee || ee.value) continue;
              if (!eligible(target) || interactive(target)) {
                releaseRow(target);
                continue;
              }
              const Fe = oe.contentBoxSize?.[0]?.blockSize ?? oe.contentRect.height;
              if (!Number.isFinite(Fe) || Fe < 12 || Fe > 6e4) {
                releaseRow(target);
                continue;
              }
              const computedStyle = env.getComputedStyle(target);
              if (
                computedStyle.contentVisibility !== "visible" ||
                computedStyle.contain !== "none" ||
                computedStyle.writingMode !== "horizontal-tb" ||
                !LAYOUT_TYPES.has(computedStyle.display) ||
                (computedStyle.display === "block" && collapsingMargins(target, computedStyle))
              ) {
                releaseRow(target);
                continue;
              }
              if (target.hasAttribute(MEASURED_ATTR) || target.style.getPropertyValue(INTRINSIC_PROP)) {
                releaseRow(target);
                continue;
              }
              k.push([target, ee, `${Math.round(Fe * 100) / 100}px`]);
            }
            for (const [oe, pe, ee] of k)
              (pendingSizes.delete(oe),
                rowObserver.unobserve(oe),
                (pe.value = ee),
                oe.style.setProperty(INTRINSIC_PROP, ee),
                (pe.ownedStyle = oe.getAttribute("style")),
                oe.setAttribute(MEASURED_ATTR, "1"),
                cse.countLayout("layoutMeasured"),
                cse.countLayout("layoutApplied"));
            if (k.length) observeText(true);
          }),
        )),
        (handleMutations = (E) =>
          runGuarded(() => {
            if (!enabled()) {
              deactivate();
              return;
            }
            let k = !1,
              oe = !1,
              pe = !1;
            for (const ee of E) {
              // Neither text edits nor class/style writes can change the presence
              // of loading or streaming attribute markers.
              if (
                ee.type === "childList" ||
                (ee.type === "attributes" && !PRESENTATION_ATTRS.has(ee.attributeName))
              )
                resetMarkers();
              const Fe = ee.target.nodeType === 1 ? ee.target : ee.target.parentElement,
                tt = Fe?.closest("[data-chat-flow-key]");
              if (
                (ee.type === "attributes" && INDEX_ATTRS.has(ee.attributeName)
                  ? ((oe = !0), SCOPE_ATTRS.has(ee.attributeName) && (pe = !0))
                  : ee.type === "childList" &&
                    (!tt || changedSubtree(ee, STRUCTURE_SELECTOR)) &&
                    ((oe = !0), changedSubtree(ee, "[data-conversation-scroll]") && (pe = !0)),
                tt && measurements.has(tt))
              ) {
                const S = measurements.get(tt);
                if (
                  ee.type === "attributes" &&
                  ee.attributeName === "style" &&
                  Fe === tt &&
                  S.value &&
                  tt.getAttribute("style") === S.ownedStyle
                )
                  continue;
                releaseRow(tt);
                if (tt.isConnected) dirty.add(tt);
                k = true;
              } else if (tt) {
                if (ee.type === "characterData") continue;
                if (measurements.size < MAX_ROWS && turnNumber(tt) < protectedTurn && dirty.size < MAX_ROWS)
                  dirty.add(tt);
                if (dirty.size || ee.type === "childList" || !PRESENTATION_ATTRS.has(ee.attributeName))
                  k = true;
              } else {
                if (
                  ee.type === "attributes" &&
                  PRESENTATION_ATTRS.has(ee.attributeName) &&
                  !(Fe === scroller && ee.attributeName === "style")
                )
                  clearRows();
                k = true;
              }
            }
            if ((pe ? invalidateScope() : oe && invalidateRows(!1), k || oe || pe)) {
              // Live chat edits otherwise query the entire history for a loading
              // marker on every DOM batch. The final stream event schedules Ue.
              if (stream?.isStreaming?.()) {
                pauseForStream();
                return;
              }
              if (historyLoading()) {
                clearRows();
                return;
              }
              if (streamBusy()) {
                pauseForStream();
                return;
              }
              if (!oe && !pe && dirty.size && (scanRows || settledIndex) && !busy()) {
                if (!measureTask && !scanTask)
                  measureTask = cse.schedule(() => runGuarded(measureBatch), "low");
              } else scheduleScan();
            }
          })),
        (mutationObserver = resources.observer(env.MutationObserver, handleMutations)),
        mutationObserver.observe(scroller, {
          subtree: !0,
          childList: !0,
          characterData: !1,
          attributes: !0,
          attributeFilter: OBSERVED_ATTRS,
        }),
        (widthObserver = resources.observer(env.ResizeObserver, (E) =>
          runGuarded(() => {
            const k = E[0]?.contentRect.width;
            if (!Number.isFinite(k)) return;
            const changed = lastWidth !== null && Math.abs(k - lastWidth) > 0.5;
            lastWidth = k;
            if (!changed) return;
            // Keep content-visibility:auto intact on offscreen turns during
            // sidebar/rightbar width changes; contain-intrinsic-block-size:auto
            // self-heals on scroll without forcing a full-chat reflow.
            if (sliding()) {
              parked = true;
              return;
            }
            scheduleScan();
          }),
        )),
        widthObserver.observe(scroller));
    }
    function scanViewport() {
      if (busy()) {
        parked = true;
        return;
      }
      if (!enabled()) {
        deactivate();
        return;
      }
      scroller &&
        (!scroller.isConnected ||
          !scroller.matches(SCROLL_SELECTOR) ||
          scroller.closest(HIDDEN_SELECTOR)) &&
        invalidateScope();
      const nextScroller = scopeIndex.read(document, () => {
        const pe = [...document.querySelectorAll(SCROLL_SELECTOR)].filter(
          (ee) => !ee.closest(HIDDEN_SELECTOR),
        );
        if (pe.length === 1) return pe[0];
        const active = pe.filter((scroll) => scroll.closest("[data-dockkit-pane-active]"));
        return active.length === 1 ? active[0] : null;
      });
      if (
        (nextScroller !== scroller && (detachScroller(), nextScroller && attachScroller(nextScroller)),
        !scroller)
      )
        return;
      if (busy()) {
        parked = true;
        return;
      }
      if (historyLoading()) {
        clearRows();
        return;
      }
      if (streamBusy()) {
        pauseForStream();
        return;
      }
      const index = rowIndex.read(scroller, (pe) => {
        const ee = [...pe.querySelectorAll("[data-chat-flow]")].filter(
          // A DSH ChatGroupSeat creates its own data-chat-flow inside
          // data-step-process-content. Only the outer list owns history.
          (flow) =>
            !flow.closest(HIDDEN_SELECTOR) &&
            !flow.hasAttribute?.("data-step-process-content") &&
            !flow.parentElement?.closest?.("[data-chat-flow]") &&
            (!flow.parentElement || flow.closest("[data-conversation-scroll]") === pe),
        );
        if (ee.length !== 1) return null;
        const all = ee[0].querySelectorAll(
          ':scope > [data-chat-flow-key][data-chat-turn], :scope > [data-slot="conversation.chat.flow"] > [data-chat-flow-key][data-chat-turn]',
        );
        if (all.length < (preferences().historyLayout === "auto" ? 80 : 8) || all.length > 12e3)
          return null;
        let tt = -1,
          prior = -1;
        for (const W of all) {
          const ce = turnNumber(W);
          ce < 0 || (ce > tt ? ((prior = tt), (tt = ce)) : ce < tt && ce > prior && (prior = ce));
        }
        return {
          all,
          prior,
        };
      });
      if (!index) {
        clearRows();
        return;
      }
      paused = !1;
      const { all: rows, prior } = index;
      if (((protectedTurn = prior), prior < 0)) {
        clearRows();
        return;
      }
      if (scanRows === rows && measureTask) return;
      cancelBatch();
      if (settledIndex === rows) {
        observeText(measurements.size > 0);
        if (dirty.size && !measureTask) measureTask = cse.schedule(() => runGuarded(measureBatch), "low");
        return;
      }
      for (const pe of [...measurements.keys()]) eligible(pe) || releaseRow(pe);
      (observeText(measurements.size > 0),
        measurements.size < MAX_ROWS &&
          ((scanRows = rows),
          (cursor = 0),
          (measureTask = cse.schedule(() => runGuarded(measureBatch), "low"))));
    }
    function resetLayout() {
      runGuarded(() => {
        if (!enabled()) {
          deactivate();
          return;
        }
        if ((invalidateScope(), clearRows(), !historyStyle)) {
          ((historyStyle = document.createElement("style")),
            (historyStyle.textContent =
              '#root [data-conversation-scroll] [data-cse-history-measured="1"]:not([data-claude-tail],[data-streaming],[data-chat-motion],:focus-within):not([hidden]):not([data-turn-process-hidden]):not(.claude-ghost *){content-visibility:auto;contain-intrinsic-block-size:auto var(--cse-history-block);}'),
            document.head.append(historyStyle),
            (themeObserver = resources.observer(env.MutationObserver, resetLayout)));
          const Ce = {
            attributes: !0,
            attributeFilter: ["data-theme", "data-ds-dark-theme", "class", "dir", "lang"],
          };
          (themeObserver.observe(document.documentElement, Ce),
            document.body && themeObserver.observe(document.body, Ce),
            (unsubscribeDom = subscribeDom(
              (E) =>
                runGuarded(
                  () =>
                    E.type === "attributes"
                      ? (E.attributeName === "contenteditable" &&
                          !!scroller &&
                          E.target.contains(scroller)) ||
                        E.attributeName === "data-chat-running" ||
                        GLOBAL_ATTRS.has(E.attributeName)
                      : E.type !== "childList" || (scroller?.isConnected && scroller.contains(E.target))
                        ? !1
                        : changedSubtree(E, "[data-conversation-scroll]")
                          ? !0
                          : !!scroller && !scroller.isConnected,
                  !1,
                ),
              (E) =>
                runGuarded(() => {
                  (E.some((k) => k.attributeName === "contenteditable") && clearRows(),
                    E.some((k) => k.type !== "attributes" || k.attributeName !== "data-chat-running") &&
                      invalidateScope(),
                    scheduleScan());
                }),
              MUTATION_CHILD | MUTATION_ATTR,
            )));
        }
        scheduleScan();
      });
    }
    function onPreferences() {
      const Ce = preferences(),
        E = `${Ce.historyLayout}|${Ce.cseMode}|${Ce.chatFont}|${Ce.readingSize}|${Ce.readingDensity}|${Ce.readingWidth}`;
      E !== layoutKey && ((layoutKey = E), resetLayout());
    }
    return (
      resources.listen(document, "visibilitychange", resume),
      cse.onActivity && resources.own(cse.onActivity(resume)),
      resources.listen(env, "cs-rail-slide-end", resume),
      spatial?.onScrollIdle &&
        resources.own(
          spatial.onScrollIdle((el) => {
            if (el === scroller || !scroller?.isConnected) resume();
          }),
        ),
      cse.motion?.onPressure && resources.own(cse.motion.onPressure(resume)),
      resources.own(() => {
        ((disposed = !0), deactivate());
      }),
      runGuarded(() => {
        (stream?.subscribe &&
          resources.own(
            stream.subscribe(({ streaming: Ce, backpressure: E = 0 }) =>
              runGuarded(() => {
                Ce || E >= 2
                  ? pauseForStream()
                  : enabled() && (observeText(measurements.size > 0), scheduleScan());
              }),
            ),
          ),
          resources.listen(env, "claude-suite:prefs", () => runGuarded(onPreferences)),
          // Intrinsic size "auto" remembers the last rendered block size.
          // A viewport or font change must not uncontain every historical turn.
          resources.listen(env, "resize", scheduleScan),
          resources.listen(document.fonts, "loadingdone", scheduleScan),
          onPreferences());
      }),
      () => resources.dispose()
    );
  }
  return {
    installHistoryLayout,
  };
}
