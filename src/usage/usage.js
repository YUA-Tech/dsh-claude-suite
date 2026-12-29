import { createTokenWriter } from "./tokenWriter.js";
import { createUsageRenderer } from "./createUsageRenderer.js";
import { createCardMount } from "./createCardMount.js";
const CASCADE_ATTR = "data-claude-cascade";
const CASCADE_SELECTOR = "[data-claude-cascade]";
const MOTION_POLICY_ATTR = "data-claude-cse-motion-policy";
export default function initUsage(
  studio,
  commonModule,
  poseModule,
  cseModule,
  selectorsModule,
  ledgerModule,
  calendarModule,
  statsModule,
  blockersModule,
  layoutModule,
  numbersModule,
  copyModule,
) {
  const springCapsule = studio?.springCapsule || (() => {});
  // The card hangs off the conversation headline. The first selector is the one
  // the host ships today; the rest are the same element under the shapes a
  // rebuilt host is likely to use, so a renamed class costs the card its place
  // in the layout instead of its existence.
  const TITLE_ANCHORS = [
    '[class*="titleGroup"] > span',
    '[class*="titleGroup"] span',
    '[class*="_headline"] :is(h1,h2,[role="heading"])',
    '[data-conversation-scroll] :is(h1,h2,[role="heading"])',
  ];
  // Sidebar remounts and session reloads publish an empty list for a moment.
  // Anything shorter than this is a reload, not an empty account.
  const USAGE_EMPTY_GRACE_MS = 1200,
    // The headline can vanish for a render or two while the host swaps panes.
    USAGE_ANCHOR_GRACE_MS = 600;
  const { MUTATION_ATTR, MUTATION_CHILD } = cseModule,
    { REDUCE_MOTION_QUERY, FORCED_COLORS_QUERY, clamp } = commonModule,
    { CHAT_FLOW_SELECTOR, HOME_STRUCTURE, createSvgEl, liveUiFirst, navigateHorizontalTabs } =
      selectorsModule,
    { createTokenLedger, daySerial, serialToMs } = ledgerModule,
    { computeUsageStats } = statsModule,
    {
      measureUsageLayout,
      readUsageLayoutState,
      scanUsageLayout,
      usageClassChange,
      usageLayoutAncestors,
      USAGE_BLOCKER_CANDIDATES,
      USAGE_BLOCKER_MARKERS,
      USAGE_LAYOUT_ATTRIBUTES,
      USAGE_SCROLL_SHOW,
      USAGE_SCROLL_HIDE,
    } = blockersModule,
    { createUsageLayoutMotion } = layoutModule,
    { createUsageMotion, createUsageNumberRoll } = numbersModule,
    { USAGE_HEAT_WEEKS, nextUsageDate, usageHeatmapGrid, usageHeatWeeksFor } = calendarModule,
    { bindUsageLocale, relativeUsageDate, usageStreakText } = copyModule,
    dateKeys = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]),
    structureSelector = HOME_STRUCTURE + ", nav.csb, " + USAGE_BLOCKER_CANDIDATES;
  function renderWeekdays(doc, L, l) {
    const fragment = doc.createDocumentFragment();
    for (let index = 0; index < 7; index += 1) {
      const labelSpan = doc.createElement("span"),
        R = ((index === 1 || index === 3 || index === 5) && l[index]) || "";
      labelSpan.textContent = R.length > 1 ? R.slice(0, 1) : R;
      fragment.append(labelSpan);
    }
    L.replaceChildren(fragment);
  }
  function renderMonths(doc, L, l, c) {
    L.style.setProperty("--usage-cols", String(c));
    const fragment = doc.createDocumentFragment();
    for (const A of l) {
      const labelSpan = doc.createElement("span");
      labelSpan.className = "csb-usage-month";
      labelSpan.style.gridColumn = `${A.col + 1} / span 3`;
      labelSpan.textContent = A.label;
      fragment.append(labelSpan);
    }
    L.replaceChildren(fragment);
  }
  const formatTokenCount = (x) => {
    const L = ["B", "M", "K"];
    let l = 1e9;
    for (let index = 0; index < L.length; index += 1, l /= 1e3) {
      if (x < l) continue;
      const d = Number((x / l).toFixed(1));
      return d >= 1e3 && index > 0 ? Number((x / (l * 1e3)).toFixed(1)) + L[index - 1] : d + L[index];
    }
    return String(Math.round(x));
  };
  function installClaudeUsageCard({
    env,
    cse,
    domBus,
    media,
    usageStore,
    prefsStore = null,
    cssCompute = null,
    spatial = null,
    stream = null,
    locale = null,
  }) {
    const doc = env.document;
    if (typeof env.MutationObserver != "function" || !doc?.body) return;
    const readStyle = env.getComputedStyle || globalThis.getComputedStyle,
      scope = cse.resources.scope();
    let storage = null;
    try {
      storage = env.localStorage;
    } catch {}
    let storageIssue = null;
    function updateStorageNotice(issue = storageIssue) {
      storageIssue = issue;
      const notice = state.card_private?.querySelector(".csb-usage-warning");
      if (!notice) return;
      state.card_private.classList.toggle("has-storage-issue", !!issue);
      notice.hidden = !issue;
      notice.textContent = state.copy_private.storageWarning[issue] || "";
      if (state.heatmapButton_private) syncLabels();
    }
    const ledger = createTokenLedger(
        storage,
        (Se) => usageStore.getById(Se),
        env.navigator?.locks,
        updateStorageNotice,
      ),
      localeBinding = bindUsageLocale(env, locale);
    scope.own(() => localeBinding.dispose());
    // Per mounted card. Event handlers read the current model after locale and host changes.
    const state = {
      copy_private: localeBinding.get(),
      refreshLabels_private: null,
      card_private: null,
      rangeIndex_private: 0,
      renderKey_private: "",
      pinnedDay_private: 0,
      stats_private: null,
      expanded_private: false,
      heatmapButton_private: null,
      collapseButton_private: null,
      summary_private: null,
      rangeLabel_private: null,
      scope_private: null,
      tooltip_private: null,
      pointerTip_private: null,
      focusTip_private: null,
      activeTip_private: null,
      layoutCache_private: null,
      view_private: null,
      weeks_private: USAGE_HEAT_WEEKS,
      lastRender_private: 0,
      renderTimer_private: 0,
      emptyTimer_private: 0,
      emptyConfirmed_private: false,
    };
    let refreshInterval = 0,
      layoutTask = 0,
      tipTask = 0,
      resizeObserver = null,
      resizeTargets = new Set(),
      layoutAncestors = new Set(),
      layoutObserver = null,
      layoutSources = null,
      lastLayout = null,
      motionTimer = 0,
      motionPending = false,
      discoveryTimer = 0,
      idleChecks = 0,
      lastMeasureTime = -1 / 0,
      trackingMotion = false,
      blockerCollections = null,
      observedSources = null,
      observedHeadline = null,
      observedPane = null;
    const layoutMotion = createUsageLayoutMotion(
      () => env.performance.now(),
      () => onLayoutChange(),
    );
    let scrollTarget = null,
      scrollPane = null,
      hiddenByScroll = false,
      skippedPane = null,
      headline = null;
    const usageMotionScale = () => {
      if (
        (cse.paused?.() || doc.visibilityState === "hidden") ||
        media.matches(REDUCE_MOTION_QUERY) ||
        media.matches(FORCED_COLORS_QUERY) ||
        doc.documentElement.getAttribute(MOTION_POLICY_ATTR) === "quiet"
      )
        return 0;
      if (cssCompute)
        return cssCompute.motionScale({
          respectForcedColors: true,
        });
      const value = Number.parseFloat(readStyle?.(doc.documentElement)?.getPropertyValue("--motion"));
      return Number.isFinite(value) ? clamp(value, 0, 2) : 1;
    };
    const cardMotion = createUsageMotion(cse, usageMotionScale);
    let reel = null;
    const usageNumbers = {
      update(...args) {
        (reel ??= createUsageNumberRoll(cse.motion, usageMotionScale, cse, studio, poseModule)).update(
          ...args,
        );
      },
      stop() {
        reel?.stop();
      },
    };
    scope.own(usageNumbers.stop);
    scope.own(
      studio.subscribe(() => {
        if (state.card_private?.hasAttribute(CASCADE_ATTR)) syncCascade();
        if (studio.blocked("digits")) usageNumbers.stop();
        if (studio.blocked()) cardMotion.stopAll();
        else if (studio.disabled("heat")) cardMotion.stopRange();
      }),
    );
    const usageNumbersVisible = () =>
      !!state.card_private?.isConnected &&
      !state.card_private.inert &&
      !state.card_private.classList.contains("is-collapsed") &&
      !state.card_private.classList.contains("is-hidden") &&
      (!state.card_private.classList.contains("is-mini") || state.expanded_private);
    const resetDetails = () => {
        usageNumbers.stop();
        cardMotion.stop("details");
        state.view_private = null;
      },
      renderTipContent = (Se) => {
        if (typeof Se == "string") {
          state.tooltip_private.classList.remove("is-rich");
          state.tooltip_private.textContent = Se;
          return;
        }
        state.tooltip_private.classList.add("is-rich");
        const container = doc.createElement("div");
        container.className = "csb-usage-tip-top";
        const labelSpan = doc.createElement("span");
        if (
          ((labelSpan.className = "csb-usage-tip-date"),
          (labelSpan.textContent = Se.title),
          container.append(labelSpan),
          Se.badge)
        ) {
          const qe = doc.createElement("span");
          qe.className = "csb-usage-tip-badge" + (Se.badgeKind ? " is-" + Se.badgeKind : "");
          qe.textContent = Se.badge;
          container.append(qe);
        }
        const gt = doc.createElement("div");
        if (((gt.className = "csb-usage-tip-sub"), Se.metric)) {
          const qe = doc.createElement("strong");
          qe.textContent = Se.metric;
          gt.append(qe);
        }
        if (Se.detail) {
          const qe = doc.createElement("span");
          qe.textContent = Se.metric ? " · " + Se.detail : Se.detail;
          gt.append(qe);
        }
        state.tooltip_private.replaceChildren(container, gt);
      };
    let tipAnimationTask = 0;
    const positionTip = (Se, ct, bt = false) => {
        if (!state.card_private || state.card_private.inert || !state.tooltip_private || !ct) return;
        const gt = state.tooltip_private.classList.contains("is-show");
        renderTipContent(ct);
        const {
          c: qe,
          r: Rt,
          t: rt,
        } = cse.geometry.measure((ca) => ({
          c: ca(state.card_private),
          r: ca(Se),
          t: ca(state.tooltip_private),
        }));
        if (Rt.bottom <= qe.top || Rt.top >= qe.bottom) {
          state.tooltip_private.classList.remove("is-show", "is-glide");
          return;
        }
        const It = rt.width / 2 + 8,
          Dt = clamp(Rt.left - qe.left + Rt.width / 2, It, Math.max(It, qe.width - It)),
          Ot = Rt.top - qe.top - rt.height - 7,
          Kt = qe.bottom - Rt.bottom - rt.height - 7,
          Fa =
            ((bt ? Kt < 0 && Ot >= 0 : Ot >= 0 || Ot >= Kt) ? Rt.top - rt.height - 7 : Rt.bottom + 7) -
            qe.top,
          Bt = clamp(Fa, 4, Math.max(4, qe.height - rt.height - 4)),
          oa = `translate3d(${Math.round(Dt - rt.width / 2)}px, ${Math.round(Bt)}px, 0)`;
        if (gt)
          (state.tooltip_private.classList.add("is-glide"),
            cse.style.property(state.tooltip_private, "transform", oa));
        else {
          state.tooltip_private.classList.remove("is-glide");
          cse.style.property(state.tooltip_private, "transform", oa);
          state.tooltip_private.classList.add("is-show");
          tipAnimationTask && cse.cancel(tipAnimationTask);
          const ca = state.tooltip_private;
          tipAnimationTask = cse.schedule(() => {
            tipAnimationTask = 0;
            state.tooltip_private === ca && ca.classList.contains("is-show") && ca.classList.add("is-glide");
          });
        }
      },
      hideTip = () => {
        state.pointerTip_private = state.focusTip_private = state.activeTip_private = null;
        tipTask && (cse.cancel(tipTask), (tipTask = 0));
        tipAnimationTask && (cse.cancel(tipAnimationTask), (tipAnimationTask = 0));
        state.tooltip_private?.classList.remove("is-show", "is-glide");
      },
      refreshTip = () => {
        tipTask ||
          (tipTask = cse.schedule(() => {
            tipTask = 0;
            state.activeTip_private = state.pointerTip_private || state.focusTip_private;
            state.activeTip_private?.el.isConnected &&
            state.card_private?.contains(state.activeTip_private.el)
              ? positionTip(
                  state.activeTip_private.el,
                  state.activeTip_private.text(),
                  state.activeTip_private.below,
                )
              : state.tooltip_private?.classList.remove("is-show", "is-glide");
          }, "write"));
      },
      bindTip = (Se, ct, bt = false) => {
        const gt = {
          el: Se,
          text: ct,
          below: bt,
        };
        Se.addEventListener("pointerenter", (event) => {
          event.pointerType !== "touch" && ((state.pointerTip_private = gt), refreshTip());
        });
        Se.addEventListener("pointerleave", () => {
          state.pointerTip_private === gt && ((state.pointerTip_private = null), refreshTip());
        });
        Se.addEventListener("focus", () => {
          Se.matches(":focus-visible") &&
            ((state.pointerTip_private = null), (state.focusTip_private = gt), refreshTip());
        });
        Se.addEventListener("blur", () => {
          state.focusTip_private === gt && ((state.focusTip_private = null), refreshTip());
        });
      },
      updateStats = (Se, ct) => {
        ct.forEach((bt, gt) => {
          const qe = Se.entries[gt];
          qe.tip = bt.tip;
          qe.label.textContent !== bt.label && (qe.label.textContent = bt.label);
          const Rt = bt.num === null ? "—" : bt.fmt(bt.num);
          usageNumbers.update(
            qe.num,
            bt.num,
            Rt,
            gt,
            usageNumbersVisible(),
            bt.key === "tokens" ? "tokens" : "number",
          );
          qe.unit && qe.unit.textContent !== bt.unit && (qe.unit.textContent = bt.unit);
          const rt = `${bt.label} ${Rt}${bt.unit ? " " + bt.unit : ""}. ${bt.tip}`;
          qe.el.getAttribute("aria-label") !== rt && qe.el.setAttribute("aria-label", rt);
        });
      },
      createStats = (Se) => {
        const container = doc.createElement("div");
        container.className = "csb-usage-stats";
        container.dataset.count = String(Se.length);
        const bt = doc.createElement("div");
        bt.className = "csb-usage-substats";
        const gt = Se.map((Rt, rt) => {
          const It = rt === 0,
            Dt = doc.createElement("div");
          Dt.className = "csb-usage-stat" + (It ? " is-hero" : "");
          Dt.dataset.stat = Rt.key;
          Dt.setAttribute("role", "group");
          Dt.tabIndex = 0;
          const labelSpan = doc.createElement("span");
          labelSpan.className = "csb-usage-label";
          labelSpan.textContent = Rt.label;
          const Kt = doc.createElement("b"),
            $t = doc.createElement("span");
          $t.className = "csb-usage-num";
          Kt.append($t);
          let Fa = null;
          if (Rt.unit) {
            const oa = doc.createElement("i");
            oa.textContent = Rt.unit;
            Kt.append(oa);
            Fa = oa;
          }
          Dt.append(Kt, labelSpan);
          const Bt = {
            key: Rt.key,
            el: Dt,
            num: $t,
            label: labelSpan,
            unit: Fa,
            tip: "",
          };
          return (bindTip(Dt, () => Bt.tip, true), (It ? container : bt).append(Dt), Bt);
        });
        container.append(bt);
        const qe = {
          row: container,
          entries: gt,
        };
        return (updateStats(qe, Se), qe);
      };
    let anchorLost = false,
      anchorTimer = 0;
    const clearAnchorTimer = () => {
      if (anchorTimer) clearTimeout(anchorTimer);
      anchorTimer = 0;
    };
    scope.own(clearAnchorTimer);
    const clearUsageTimer = () => {
      if (state.renderTimer_private) clearTimeout(state.renderTimer_private);
      state.renderTimer_private = 0;
    };
    const clearEmptyTimer = () => {
      if (state.emptyTimer_private) clearTimeout(state.emptyTimer_private);
      state.emptyTimer_private = 0;
    };
    scope.own(clearUsageTimer);
    scope.own(clearEmptyTimer);
    const cssPx = (v) => Number.parseFloat(v) || 0,
      // Re-derives the column count from the card's usable grid width. Returns
      // true when it changed, so the caller re-renders the grid once.
      syncHeatWeeks = (width) => {
        const cs = readStyle(state.card_private),
          weeks = usageHeatWeeksFor(
            width -
              cssPx(cs.paddingLeft) -
              cssPx(cs.paddingRight) -
              cssPx(cs.getPropertyValue("--usage-axis-w")) -
              cssPx(cs.getPropertyValue("--usage-axis-gap")),
            cssPx(cs.getPropertyValue("--usage-gap")),
          );
        if (weeks === state.weeks_private) return false;
        state.weeks_private = weeks;
        return true;
      };
    const renderUsage = createUsageRenderer({
      state,
      USAGE_EMPTY_GRACE_MS,
      createSvgEl,
      daySerial,
      serialToMs,
      computeUsageStats,
      nextUsageDate,
      usageHeatmapGrid,
      relativeUsageDate,
      usageStreakText,
      dateKeys,
      renderWeekdays,
      renderMonths,
      formatTokenCount,
      env,
      cse,
      usageStore,
      spatial,
      stream,
      doc,
      readStyle,
      ledger,
      cardMotion,
      usageNumbers,
      resetDetails,
      hideTip,
      refreshTip,
      updateStats,
      createStats,
      clearUsageTimer,
      clearEmptyTimer,
      setExpanded: (...values) => setExpanded(...values),
      layoutNow: (...values) => layoutNow(...values),
    });
    const syncLabels = () => {
        if (!state.collapseButton_private || !state.heatmapButton_private) return;
        const ct =
          state.collapseButton_private.getAttribute("aria-expanded") === "true"
            ? state.copy_private.collapse
            : state.copy_private.expand;
        state.collapseButton_private.setAttribute("aria-label", ct);
        state.collapseButton_private.title = ct;
        const bt =
          (state.expanded_private ? state.copy_private.collapseHeatmap : state.copy_private.expandHeatmap) +
          (storageIssue ? " · " + state.copy_private.storageWarning[storageIssue] : "");
        state.heatmapButton_private.setAttribute(
          "aria-label",
          state.heatmapButton_private.getAttribute("aria-disabled") === "true"
            ? bt + ". " + state.copy_private.popupUnavailable
            : bt,
        );
        state.heatmapButton_private.title =
          state.heatmapButton_private.getAttribute("aria-disabled") === "true"
            ? state.copy_private.popupUnavailable
            : bt;
      },
      setExpanded = (Se) => {
        state.expanded_private = Se;
        state.heatmapButton_private?.setAttribute("aria-expanded", String(Se));
        syncLabels();
      };
    const mountCard = createCardMount({
      state,
      springCapsule,
      createSvgEl,
      navigateHorizontalTabs,
      daySerial,
      env,
      cse,
      stream,
      doc,
      updateStorageNotice,
      cardMotion,
      usageNumbers,
      hideTip,
      renderUsage,
      syncLabels,
      setExpanded,
      layoutNow: (...values) => layoutNow(...values),
    });
    let railActive = false,
      railMove = null;
    function stopRail() {
      railActive = false;
      railMove?.cancel();
      railMove = null;
    }
    const readLayout = () =>
        cse.geometry.measure((Se) => {
          if (railActive || !state.card_private || !headline) return null;
          const ct = layoutMotion.read(),
            { revision, settlement } = ct,
            qe = (layoutSources ??= scanUsageLayout(doc)),
            transformOnly = ct.transformOnly,
            rt =
              transformOnly &&
              state.layoutCache_private?.sources === qe &&
              state.layoutCache_private.headline === headline &&
              state.layoutCache_private.motionRevision === revision;
          if (!rt) {
            const documentElement = doc.documentElement,
              Kt =
                documentElement.hasAttribute("data-windows-titlebar") &&
                !documentElement.hasAttribute("data-fullscreen"),
              $t =
                cssCompute?.chromeTop() ??
                (Kt
                  ? parseFloat(readStyle(documentElement).getPropertyValue("--dsh-frame-chrome-top")) ||
                    parseFloat(
                      readStyle(documentElement).getPropertyValue("--dsh-windows-titlebar-height"),
                    ) ||
                    40
                  : 0);
            if (
              ((state.layoutCache_private = readUsageLayoutState(env, headline, $t, qe, hiddenByScroll)),
              transformOnly &&
                ((state.layoutCache_private.motionRevision = revision),
                (state.layoutCache_private.rects = new Map()),
                lastLayout?.mode === "full" || lastLayout?.mode === "compact"))
            ) {
              const Fa = state.card_private.querySelector(".csb-usage-body"),
                Bt =
                  Fa && !state.card_private.classList.contains("is-collapsed")
                    ? Math.max(0, Fa.scrollHeight - Fa.clientHeight)
                    : 0;
              state.layoutCache_private.fit = Math.ceil(Se(state.card_private).height + Bt + 2);
            }
          }
          let It = Se;
          rt
            ? (It = (Ot) => state.layoutCache_private.rects.get(Ot) ?? Se(Ot))
            : transformOnly &&
              (It = (Ot) => {
                const Kt = Se(Ot);
                for (const $t of ct.moving) if ($t === Ot || $t.contains(Ot)) return Kt;
                return (state.layoutCache_private.rects.set(Ot, Kt), Kt);
              });
          const Dt = measureUsageLayout(state.layoutCache_private, It, state.expanded_private, lastLayout);
          return (
            (Dt.heightCap =
              Dt.mode === lastLayout?.mode && Dt.width === lastLayout?.width && state.layoutCache_private.fit
                ? Math.min(Dt.maxHeight, state.layoutCache_private.fit)
                : Dt.maxHeight),
            (Dt.short = !!Dt.expanded && Dt.maxHeight < 190),
            (lastMeasureTime = env.performance.now()),
            {
              target: state.card_private,
              headline,
              ...Dt,
              motionRevision: revision,
              settlement,
            }
          );
        }),
      applyLayout = (Se) => {
        if (
          anchorLost ||
          !Se ||
          railActive ||
          Se.target !== state.card_private ||
          Se.headline !== headline ||
          !state.card_private.isConnected ||
          !headline.isConnected
        )
          return;
        const { pane, sources, mode, expanded, scrolled } = Se;
        hiddenByScroll !== scrolled && (state.layoutCache_private = null);
        hiddenByScroll = scrolled;
        scrollPane = pane;
        observeLayout(sources);
        !expanded && state.expanded_private && setExpanded(false);
        const rt = lastLayout;
        if (
          ((rt?.mode !== mode || rt?.width !== Se.width) && (state.layoutCache_private = null),
          (lastLayout = Se),
          rt &&
            rt.mode === mode &&
            rt.expanded === expanded &&
            rt.canExpand === Se.canExpand &&
            rt.dockEdge === Se.dockEdge &&
            rt.x === Se.x &&
            rt.y === Se.y &&
            rt.width === Se.width &&
            rt.heightCap === Se.heightCap &&
            rt.short === Se.short)
        ) {
          trackMotion();
          return;
        }
        const It = mode === "hidden",
          Dt = state.card_private.classList.contains("is-popped"),
          Ot = state.card_private.classList.contains("is-hidden"),
          activeElement = doc.activeElement;
        Dt &&
          !expanded &&
          (cardMotion.stopRange(), cardMotion.stop("surface"), cardMotion.stop("details"), hideTip());
        cse.style.attribute(state.card_private, "data-mode", mode);
        state.card_private.classList.toggle(
          "is-unfolding",
          mode === "mini" && rt?.mode === "mini" && Dt !== !!expanded && !railActive,
        );
        state.card_private.classList.toggle("is-compact", mode === "compact");
        state.card_private.classList.toggle("is-mini", mode === "mini");
        state.card_private.classList.toggle("is-popped", !!expanded);
        state.card_private.classList.toggle("is-short", Se.short);
        state.card_private.classList.toggle("is-narrow", mode === "mini" && Se.width < 205);
        mode !== "hidden" && !(mode === "mini" && !expanded) && syncHeatWeeks(Se.width) && renderUsage(true);
        const $t = mode === "mini" && !Se.canExpand;
        (state.heatmapButton_private.getAttribute("aria-disabled") === "true") !== $t &&
          ($t
            ? state.heatmapButton_private.setAttribute("aria-disabled", "true")
            : state.heatmapButton_private.removeAttribute("aria-disabled"),
          syncLabels());
        It
          ? Ot ||
            (state.card_private.contains(activeElement) && activeElement?.blur(),
            usageNumbers.stop(),
            cardMotion.stopAll(),
            hideTip())
          : (cse.style.property(state.card_private, "left", Se.x + "px"),
            cse.style.property(state.card_private, "top", Se.y + "px"),
            cse.style.property(
              state.card_private,
              "--usage-dock-gap",
              Math.max(0, Se.x - Se.dockEdge) + "px",
            ),
            cse.style.property(state.card_private, "--usage-width", Se.width + "px"),
            cse.style.property(state.card_private, "--usage-max-height", Se.heightCap + "px"),
            activeElement === state.heatmapButton_private &&
              mode !== "mini" &&
              state.collapseButton_private?.focus({
                preventScroll: true,
              }),
            mode === "mini" &&
              !expanded &&
              activeElement !== state.heatmapButton_private &&
              state.card_private.contains(activeElement) &&
              state.heatmapButton_private?.focus({
                preventScroll: true,
              }));
        state.card_private.inert !== It && (state.card_private.inert = It);
        state.card_private.classList.toggle("is-hidden", It);
        announceHomeCard();
        !usageNumbersVisible() && usageNumbers.stop();
        Ot &&
          !It &&
          !state.card_private.hasAttribute(CASCADE_ATTR) &&
          cardMotion.surface(state.card_private);
        trackMotion();
      };
    function announceHomeCard() {
      const card = state.card_private,
        pane = headline?.closest?.(CASCADE_SELECTOR);
      if (
        !card?.isConnected ||
        card.inert ||
        !pane?.getAttribute(CASCADE_ATTR)?.includes(" waiting")
      )
        return;
      queueMicrotask(() => {
        if (
          card === state.card_private &&
          card.isConnected &&
          !card.inert &&
          headline?.closest?.(CASCADE_SELECTOR) === pane
        )
          doc.dispatchEvent(
            new env.CustomEvent("claude-suite:home-ready", {
              detail: pane,
            }),
          );
      });
    }
    function syncCascade(active = doc.activeElement) {
      if (!state.card_private) return;
      const pane = headline?.closest?.(CASCADE_SELECTOR);
      const attribute = pane?.getAttribute(CASCADE_ATTR);
      // Once interrupted, skip the rest of this entrance, including the waiting phase.
      if (!pane) skippedPane = null;
      else if (state.card_private.contains(active) || studio.blocked("home") || studio.disabled("heat"))
        skippedPane = pane;
      !pane || skippedPane === pane
        ? state.card_private.removeAttribute(CASCADE_ATTR)
        : state.card_private.getAttribute(CASCADE_ATTR) !== attribute &&
          state.card_private.setAttribute(CASCADE_ATTR, attribute);
    }
    const cancelMotionTimer = () => {
        motionTimer && env.clearTimeout(motionTimer);
        motionTimer = 0;
        motionPending = false;
      },
      scheduleLayout = () => {
        railActive ||
          !state.card_private ||
          layoutTask ||
          (cse.paused?.() || doc.visibilityState === "hidden") ||
          (layoutTask = cse.schedulePipeline(
            () => {
              try {
                return readLayout();
              } catch (error) {
                throw ((layoutTask = 0), error);
              }
            },
            null,
            (Se) => {
              layoutTask = 0;
              applyLayout(Se);
            },
          ));
      },
      invalidateLayout = () => {
        state.layoutCache_private = null;
        cancelMotionTimer();
        scheduleLayout();
      },
      layoutNow = () => {
        state.layoutCache_private = null;
        cancelMotionTimer();
        layoutTask && (cse.cancel(layoutTask), (layoutTask = 0));
        applyLayout(readLayout());
      };
    scope.listen(env, "cs-rail-slide-start", ({ detail }) => {
      if (
        !state.card_private?.isConnected ||
        !headline?.isConnected ||
        !detail?.frame?.contains(headline) ||
        !state.card_private.animate ||
        !detail.timing?.duration
      )
        return;
      const from = !state.card_private.inert && state.card_private.getBoundingClientRect();
      stopRail();
      layoutSources = null;
      layoutNow();
      if (!from || state.card_private.inert || !lastLayout) return;
      const dx = from.left - lastLayout.x,
        dy = from.top - lastLayout.y;
      railActive = true;
      if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
      try {
        // Independent translate leaves the card's own surface effects intact.
        railMove = state.card_private.animate(
          [{ translate: dx + "px " + dy + "px" }, { translate: "0px 0px" }],
          { ...detail.timing, id: "cs-usage-rail" },
        );
      } catch {
        stopRail();
      }
    });
    scope.listen(env, "cs-rail-slide-end", () => {
      stopRail();
      layoutSources = null;
      if (state.card_private?.isConnected) invalidateLayout();
    });
    scope.own(stopRail);
    function trackMotion() {
      if (hiddenByScroll || (cse.paused?.() || doc.visibilityState === "hidden")) return;
      const Se = layoutMotion.read();
      if (lastLayout && lastLayout.settlement !== Se.settlement) {
        invalidateLayout();
        return;
      }
      if (!Se.moving.size || layoutTask || motionTimer) return;
      const bt = (Se.transformOnly ? 33 : 49) - (env.performance.now() - lastMeasureTime);
      bt <= 4
        ? scheduleLayout()
        : ((motionPending = true),
          (motionTimer = env.setTimeout(() => {
            motionTimer = 0;
            motionPending = false;
            scheduleLayout();
          }, bt - 4)));
    }
    function pollAnimations(Se = false) {
      if (
        cse.paused?.() || !trackingMotion ||
        (typeof doc.getAnimations != "function" && typeof env.Element?.prototype?.getAnimations != "function")
      ) {
        discoveryTimer && env.clearTimeout(discoveryTimer);
        discoveryTimer = 0;
        idleChecks = 0;
        return;
      }
      if (
        (Se &&
          idleChecks &&
          ((idleChecks = 0), discoveryTimer && env.clearTimeout(discoveryTimer), (discoveryTimer = 0)),
        discoveryTimer)
      )
        return;
      const ct = typeof doc.getAnimations == "function" ? 100 : 160,
        bt = idleChecks >= 5 ? 500 : idleChecks >= 2 ? 250 : ct;
      discoveryTimer = env.setTimeout(() => {
        if (((discoveryTimer = 0), !trackingMotion || (cse.paused?.() || doc.visibilityState === "hidden"))) return;
        layoutMotion.discover(doc, layoutAncestors);
        const { revision, moving } = layoutMotion.read(),
          Rt = lastLayout?.motionRevision !== revision;
        idleChecks = Rt || moving.size ? 0 : Math.min(5, idleChecks + 1);
        Rt && onLayoutChange();
        // CSS events, layout mutations and ResizeObserver re-arm discovery.
        // A stable page must not keep querying document.getAnimations().
        if (moving.size || idleChecks < 3) pollAnimations();
      }, bt);
    }
    const onPaneScroll = () => {
        const Se = (scrollPane?.scrollTop ?? 0) > (hiddenByScroll ? USAGE_SCROLL_SHOW : USAGE_SCROLL_HIDE);
        Se !== hiddenByScroll && (Se || (layoutSources = null), invalidateLayout());
      },
      onLayoutChange = () => {
        (!hiddenByScroll || (scrollPane?.scrollTop ?? 0) <= USAGE_SCROLL_SHOW) &&
          (pollAnimations(true), invalidateLayout());
      },
      onResize = () => {
        motionPending || cardMotion.isAnimatingRange()
          ? (state.layoutCache_private = null)
          : onLayoutChange();
      },
      onLayoutMutation = (Se) => {
        let ct = false,
          bt = false;
        const gt =
          Se.length >= 64 &&
          trackingMotion &&
          layoutSources &&
          typeof doc.getElementsByClassName == "function";
        for (const qe of Se) {
          const Rt = layoutAncestors.has(qe.target);
          if (qe.attributeName !== "class" || gt) {
            ct ||= Rt;
            bt ||= qe.attributeName === "class";
            continue;
          }
          const rt = usageClassChange(qe.target, Rt, layoutSources);
          if (rt === "topology") {
            layoutSources = null;
            onLayoutChange();
            return;
          }
          ct ||= rt === "geometry";
        }
        if (gt && bt) {
          blockerCollections ??= {
            chips: doc.getElementsByClassName("csu-chips"),
            nav: doc.getElementsByClassName("csb"),
          };
          const { chips, nav: Rt } = blockerCollections,
            rt = layoutSources.chips;
          let It = chips.length !== rt.size;
          if (!It) {
            for (let index = 0; index < chips.length; index++)
              if (!rt.has(chips[index])) {
                It = true;
                break;
              }
          }
          let Dt = null;
          for (let index = 0; index < Rt.length; index++)
            if (Rt[index].localName === "nav") {
              Dt = Rt[index];
              break;
            }
          (It || Dt !== layoutSources.nav) && ((layoutSources = null), (ct = true));
        }
        ct && onLayoutChange();
      };
    function observeLayout(Se) {
      scrollTarget !== scrollPane &&
        (scrollTarget?.removeEventListener("scroll", onPaneScroll),
        (scrollTarget = scrollPane),
        scrollTarget?.addEventListener("scroll", onPaneScroll, {
          passive: true,
        }));
      const ct = !hiddenByScroll && !cse.paused?.() && doc.visibilityState !== "hidden";
      if (
        Se === observedSources &&
        headline === observedHeadline &&
        scrollPane === observedPane &&
        ct === trackingMotion
      )
        return;
      observedSources = Se;
      observedHeadline = headline;
      observedPane = scrollPane;
      const bt = new Set([headline, scrollPane, Se.nav, ...Se.blockers].filter(Boolean));
      resizeObserver || (resizeObserver = scope.observer(env.ResizeObserver, onResize));
      for (const qe of resizeTargets) bt.has(qe) || resizeObserver?.unobserve(qe);
      for (const qe of bt) resizeTargets.has(qe) || resizeObserver?.observe(qe);
      resizeTargets = bt;
      const gt = usageLayoutAncestors(bt);
      if (!(
        ct === trackingMotion &&
        gt.size === layoutAncestors.size &&
        [...gt].every((qe) => layoutAncestors.has(qe))
      )) {
        if (!layoutObserver) layoutObserver = new env.MutationObserver(onLayoutMutation);
        else {
          const qe = layoutObserver.takeRecords?.() ?? [];
          layoutObserver.disconnect();
          qe.length && onLayoutMutation(qe);
        }
        trackingMotion = ct;
        const classNodes = ct
          ? new Set(
              [
                Se.nav,
                ...Se.blockers,
                ...(Se.chips || []),
                ...(typeof doc.getElementsByClassName == "function"
                  ? Array.from(doc.getElementsByClassName("csu-chips"))
                  : []),
              ].filter((node) => node && node !== doc.documentElement),
            )
          : new Set();
        for (const qe of gt)
          (qe !== doc.documentElement &&
            layoutObserver.observe(qe, {
              attributeFilter:
                classNodes.has(qe) || ct ? [...USAGE_LAYOUT_ATTRIBUTES, "class"] : USAGE_LAYOUT_ATTRIBUTES,
            }),
            layoutAncestors.has(qe) || layoutMotion.seed(qe));
        for (const qe of classNodes)
          qe === doc.documentElement ||
            gt.has(qe) ||
            layoutObserver.observe(qe, {
              attributeFilter: ["class"],
            });
        layoutMotion.retain(gt);
        layoutAncestors = gt;
        pollAnimations(true);
      }
    }
    const unmountCard = () => {
        anchorLost = false;
        clearAnchorTimer();
        stopRail();
        state.scope_private?.dispose();
        state.scope_private = null;
        resizeObserver && (resizeObserver.disconnect(), (resizeObserver = null));
        layoutObserver && (layoutObserver.disconnect(), (layoutObserver = null));
        resizeTargets.clear();
        layoutAncestors.clear();
        layoutSources = observedSources = observedHeadline = observedPane = null;
        state.layoutCache_private = lastLayout = null;
        trackingMotion = false;
        blockerCollections = null;
        pollAnimations();
        cancelMotionTimer();
        layoutMotion.clear();
        scrollTarget && (scrollTarget.removeEventListener("scroll", onPaneScroll), (scrollTarget = null));
        layoutTask && (cse.cancel(layoutTask), (layoutTask = 0));
        refreshInterval && (clearInterval(refreshInterval), (refreshInterval = 0));
        tipTask && (cse.cancel(tipTask), (tipTask = 0));
        state.expanded_private = false;
        hiddenByScroll = false;
        cardMotion.stopAll();
        hideTip();
        resetDetails();
        state.card_private && state.card_private.remove();
        state.card_private = null;
        state.refreshLabels_private = null;
        state.heatmapButton_private = null;
        state.collapseButton_private = null;
        state.summary_private = null;
        state.rangeLabel_private = null;
        state.tooltip_private = null;
        scrollPane = null;
        headline = null;
        state.renderKey_private = "";
      },
      syncCard = () => {
        const ct =
            doc.activeElement?.closest?.("[data-dockkit-pane]") ||
            doc.activeElement?.closest?.('[data-slot="main.conversation"]'),
          gt =
            doc.querySelector?.(
              '[data-dockkit-pane][data-dockkit-pane-active]:not([data-dockkit-pane-active="false"]), [data-dockkit-pane][data-dockkit-active="true"], [data-dockkit-pane][data-active="true"], [data-dockkit-pane][aria-selected="true"]',
            ) ||
            ct ||
            (state.card_private?.contains(doc.activeElement)
              ? headline?.closest?.("[data-dockkit-pane]") ||
                headline?.closest?.('[data-slot="main.conversation"]')
              : null),
          // Desktop may mark a sibling dock active while the home hero lives outside it.
          findTitle = (scope) => TITLE_ANCHORS.map((selector) => liveUiFirst(scope, selector)).find(Boolean),
          qe =
            findTitle(gt || doc) ||
            (gt &&
              Array.from(doc.querySelectorAll('[class*="_composerHero"]'))
                .filter(
                  (hero) =>
                    !hero.closest(
                      '[hidden],[inert],[aria-hidden="true"],[data-claude-ghost],[data-dockkit-pane]',
                    ) && hero.getClientRects().length,
                )
                .map(findTitle)
                .find(Boolean)),
          Rt =
            qe &&
            (qe.closest('[class*="titleGroup"]') || qe.closest('[class*="_headline"]') || qe.parentElement),
          rt = Rt && (Rt.closest('[class*="_headline"]') || Rt.parentElement);
        if (!rt) {
          if (!state.card_private || !state.card_private.isConnected) {
            unmountCard();
            return;
          }
          // Keep the card (pinned day, open popup, built grid) through a short
          // anchor gap, but never leave it floating over content it does not own.
          if (!anchorLost) {
            anchorLost = true;
            state.card_private.contains(doc.activeElement) && doc.activeElement?.blur?.();
            usageNumbers.stop();
            cardMotion.stopAll();
            hideTip();
            state.card_private.inert = true;
            state.card_private.classList.add("is-hidden");
            lastLayout = state.layoutCache_private = null;
          }
          anchorTimer ||
            (anchorTimer = setTimeout(() => {
              anchorTimer = 0;
              anchorLost && unmountCard();
            }, USAGE_ANCHOR_GRACE_MS));
          return;
        }
        if (anchorLost) {
          anchorLost = false;
          clearAnchorTimer();
          lastLayout = state.layoutCache_private = null;
        }
        if (
          state.card_private &&
          state.card_private.isConnected &&
          state.card_private.parentElement === doc.body
        ) {
          headline !== rt && ((headline = rt), (layoutSources = null), syncCascade());
          layoutNow();
          return;
        }
        unmountCard();
        state.pinnedDay_private = 0;
        headline = rt;
        doc.body.append(mountCard());
        syncCascade();
        layoutNow();
        // Avoid a synchronous layout flush immediately after mounting.
        const card = state.card_private;
        const ready = () => card.classList.remove("is-mounting");
        const frame = cse.schedule(ready);
        if (frame) state.scope_private.own(() => cse.cancel(frame));
        else ready();
        !state.card_private.inert &&
          !state.card_private.hasAttribute(CASCADE_ATTR) &&
          cardMotion.surface(state.card_private);
      };
    let mountTask = 0;
    const scheduleMount = () => {
      mountTask ||
        (mountTask = cse.schedule(() => {
          mountTask = 0;
          syncCard();
        }));
    };
    let renderTask = 0;
    const scheduleRender = () => {
      if (!state.card_private?.isConnected) {
        scheduleMount();
        return;
      }
      renderTask ||
        (renderTask = cse.schedule(() => {
          renderTask = 0;
          renderUsage();
        }));
    };
    scope.own(
      domBus.subscribe(
        (event) => {
          if (event.type === "attributes")
            return [
              "data-dockkit-pane-active",
              "data-dockkit-active",
              "data-active",
              "aria-selected",
            ].includes(event.attributeName)
              ? !!event.target?.matches?.('[data-dockkit-pane], [data-slot="main.conversation"]')
              : USAGE_BLOCKER_MARKERS.has(event.attributeName)
                ? true
                : domBus.changesStructure(event, HOME_STRUCTURE);
          if (event.type !== "childList" || domBus.recordClosest(event, CHAT_FLOW_SELECTOR)) return false;
          for (const ct of event.removedNodes) if (layoutAncestors.has(ct)) return true;
          return domBus.changesStructure(event, structureSelector);
        },
        () => {
          layoutSources = null;
          scheduleMount();
        },
        MUTATION_CHILD | MUTATION_ATTR,
      ),
    );
    const writer = createTokenWriter(ledger, stream, () => {
      if (state.card_private?.isConnected) renderUsage(true);
    });
    scope.own(() => {
      if (mountTask) cse.cancel(mountTask);
      if (renderTask) cse.cancel(renderTask);
      try {
        writer.dispose();
      } finally {
        unmountCard();
      }
    });
    scope.own(usageStore.onNativeUsage(writer.queue));
    scope.own(usageStore.onRows(scheduleRender));
    if (stream?.subscribe) scope.own(stream.subscribe(writer.onStream));
    scope.own(
      spatial
        ? spatial.registerRegion("usage-card", () =>
            state.card_private?.isConnected && !state.card_private.classList.contains("is-hidden")
              ? state.card_private.getBoundingClientRect()
              : null,
          )
        : () => {},
    );
    scope.own(spatial ? spatial.onLayoutShift(invalidateLayout) : () => {});
    scope.own(
      spatial?.onSettle
        ? spatial.onSettle(() => {
            hideTip();
            cardMotion.stopRange();
          })
        : () => {},
    );
    scope.own(
      media.subscribe(REDUCE_MOTION_QUERY, (Se) => {
        if (Se) {
          usageNumbers.stop();
          cardMotion.stopAll();
        }
      }),
    );
    scope.own(
      media.subscribe(FORCED_COLORS_QUERY, (Se) => {
        if (Se) {
          usageNumbers.stop();
          cardMotion.stopAll();
        }
      }),
    );
    const refreshLocale = () => {
        const Se = localeBinding.get();
        Se !== state.copy_private &&
          (usageNumbers.stop(),
          (state.copy_private = Se),
          updateStorageNotice(),
          state.refreshLabels_private?.(),
          renderUsage(true));
      },
      unsubscribeLocale = localeBinding.subscribe(refreshLocale);
    typeof unsubscribeLocale == "function" && scope.own(unsubscribeLocale);
    scope
      .observer(env.MutationObserver, (Se) => {
        for (const ct of Se)
          ct.attributeName === "lang"
            ? refreshLocale()
            : ct.attributeName === MOTION_POLICY_ATTR
              ? doc.documentElement.getAttribute(MOTION_POLICY_ATTR) === "quiet" &&
                (usageNumbers.stop(), cardMotion.stopAll())
              : onLayoutChange();
      })
      ?.observe(doc.documentElement, {
        attributeFilter: ["lang", MOTION_POLICY_ATTR, ...USAGE_LAYOUT_ATTRIBUTES],
      });
    scope.listen(env, "pagehide", () => {
      usageNumbers.stop();
      cardMotion.stopAll();
      writer.flush(true);
    });
    let ledgerTask = 0;
    const redrawCard = () => state.card_private?.isConnected && renderUsage(true);
    scope.listen(env, "claude-suite:session-removed", (event) => {
      const id = event?.detail?.id;
      const retain = prefsStore
        ? prefsStore.get().retainDeletedUsage === true
        : ledger.shouldRetainDeleted?.();
      if (retain) {
        writer.flush(true);
        ledger.retain?.(id);
        redrawCard();
        return;
      }
      writer.forget(id);
      ledger.forget(id) && redrawCard();
    });
    scope.listen(env, "claude-suite:usage-clear", () => {
      writer.clear?.();
      ledger.clear?.();
      state.renderKey_private = "";
      state.view_private?.unpin?.();
      state.pinnedDay_private = 0;
      hideTip();
      redrawCard();
    });
    scope.listen(env, "storage", (event) => {
      if (event.storageArea && event.storageArea !== storage) return;
      if (event.key === null || (event.key === "claudeSuiteTokenLedger" && event.newValue === null))
        ledger.storageCleared();

      !ledger.isStorageKey(event.key) ||
        ledgerTask ||
        (ledgerTask = cse.schedule(() => {
          ledgerTask = 0;
          ledger.refresh();
          state.card_private?.isConnected && renderUsage(true);
        }, "low"));
    });
    scope.own(() => {
      ledgerTask && cse.cancel(ledgerTask);
    });
    scope.listen(doc, "focusin", (event) => {
      if (state.card_private?.hasAttribute(CASCADE_ATTR)) syncCascade(event.target);
      event.target?.closest?.('[data-dockkit-pane], [data-slot="main.conversation"]') && scheduleMount();
    });
    scope.listen(env, "resize", invalidateLayout);
    const onMotionEvent = (Se) => {
      layoutAncestors.has(Se.target) && layoutMotion.handle(Se) && onLayoutChange();
    };
    for (const Se of [
      "transitionrun",
      "transitionstart",
      "transitionend",
      "transitioncancel",
      "animationstart",
      "animationend",
      "animationcancel",
    ])
      scope.listen(doc, Se, onMotionEvent, true);
    const refreshFocus = () => {
        if ((cse.paused?.() || doc.visibilityState === "hidden")) {
          pollAnimations();
          hideTip();
          stopRail();
          clearUsageTimer();
          usageNumbers.stop();
          cardMotion.stopAll();
          writer.flush(true);
          cancelMotionTimer();
          observedSources && observeLayout(observedSources);
          return;
        }
        layoutSources = null;
        for (const Se of layoutAncestors) layoutMotion.seed(Se);
        scheduleMount();
        invalidateLayout();
    };
    if (cse.onActivity) scope.own(cse.onActivity(refreshFocus));
    else scope.listen(doc, "visibilitychange", refreshFocus);
    return (
      scope.listen(env.visualViewport, "resize", invalidateLayout),
      scope.listen(doc, "claude-suite:cascade", () => {
        syncCard();
        syncCascade();
        announceHomeCard();
        invalidateLayout();
      }),
      scope.listen(env.visualViewport, "scroll", invalidateLayout),
      syncCard(),
      () => scope.dispose()
    );
  }
  return {
    installClaudeUsageCard,
  };
}
