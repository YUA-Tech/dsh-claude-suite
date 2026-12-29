export function createCardMount({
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
  layoutNow,
}) {
  function mountCard() {
    // A hot reload can detach the card during a burst of queued clicks.
    state.scope_private = cse.resources.scope();
    state.card_private = doc.createElement("div");
    state.card_private.className = "csb-usage is-mounting";
    state.card_private.setAttribute("role", "region");
    state.heatmapButton_private = doc.createElement("button");
    state.heatmapButton_private.type = "button";
    state.heatmapButton_private.className = "csb-usage-pill";
    state.heatmapButton_private.setAttribute("aria-expanded", "false");
    state.heatmapButton_private.setAttribute("aria-controls", "csb-usage-details");
    state.heatmapButton_private.setAttribute(
      "aria-describedby",
      "csb-usage-pill-value csb-usage-pill-context",
    );
    state.heatmapButton_private.appendChild(
      createSvgEl(
        doc,
        {
          class: "csb-usage-pill-grid",
          width: 14,
          height: 14,
          viewBox: "0 0 16 16",
          fill: "currentColor",
          "aria-hidden": "true",
        },
        [
          [
            "rect",
            {
              x: 2,
              y: 2,
              width: 5,
              height: 5,
              rx: 1.4,
              opacity: ".32",
            },
          ],
          [
            "rect",
            {
              x: 9,
              y: 2,
              width: 5,
              height: 5,
              rx: 1.4,
              opacity: ".62",
            },
          ],
          [
            "rect",
            {
              x: 2,
              y: 9,
              width: 5,
              height: 5,
              rx: 1.4,
              opacity: ".55",
            },
          ],
          [
            "rect",
            {
              x: 9,
              y: 9,
              width: 5,
              height: 5,
              rx: 1.4,
              opacity: ".95",
            },
          ],
        ],
      ),
    );
    state.summary_private = doc.createElement("span");
    state.summary_private.className = "csb-usage-pill-val";
    state.summary_private.id = "csb-usage-pill-value";
    state.summary_private.textContent = state.copy_private.title;
    state.rangeLabel_private = doc.createElement("span");
    state.rangeLabel_private.className = "csb-usage-pill-sub";
    state.rangeLabel_private.id = "csb-usage-pill-context";
    const labelSpan = doc.createElement("span");
    labelSpan.className = "csb-usage-pill-chev";
    labelSpan.setAttribute("aria-hidden", "true");
    labelSpan.appendChild(
      createSvgEl(
        doc,
        {
          width: 12,
          height: 12,
          viewBox: "0 0 16 16",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": 1.5,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        },
        [
          [
            "path",
            {
              d: "m4.5 6.25 3.5 3.5 3.5-3.5",
            },
          ],
        ],
      ),
    );
    state.heatmapButton_private.append(state.summary_private, state.rangeLabel_private, labelSpan);
    state.scope_private.listen(state.heatmapButton_private, "click", () => {
      state.heatmapButton_private.getAttribute("aria-disabled") !== "true" &&
        (cardMotion.stop("surface"), setExpanded(!state.expanded_private), hideTip(), layoutNow());
    });
    const container = doc.createElement("div");
    container.className = "csb-usage-head";
    const bt = doc.createElement("span"),
      gt = doc.createElement("div");
    gt.className = "csb-usage-tabs";
    gt.setAttribute("role", "tablist");
    gt.style.setProperty("--usage-tab-index", String(state.rangeIndex_private));
    const qe = doc.createElement("span");
    qe.className = "csb-usage-thumb";
    qe.setAttribute("aria-hidden", "true");
    gt.append(qe);
    state.scope_private.listen(qe, "transitionrun", springCapsule);
    const Rt = state.copy_private.ranges.map((Bt, oa) => {
      const button = doc.createElement("button");
      return (
        (button.type = "button"),
        button.setAttribute("role", "tab"),
        (button.id = `csb-usage-range-${oa}`),
        button.setAttribute("aria-controls", "csb-usage-results"),
        button.setAttribute("aria-selected", oa === state.rangeIndex_private ? "true" : "false"),
        (button.tabIndex = oa === state.rangeIndex_private ? 0 : -1),
        oa === state.rangeIndex_private && button.classList.add("is-on"),
        state.scope_private.listen(button, "click", () => {
          if (oa === state.rangeIndex_private) return;
          // The card refreshes once a minute, so the grid can still show
          // yesterday. Commit the day shift without animation first, or the
          // range animation would replay it as a second movement.
          state.view_private && state.view_private.todaySerial !== daySerial(Date.now()) && renderUsage(true);
          const bn = cardMotion.beforeRangeKeyed(
            Kt,
            state.view_private?.heatwrap,
            state.view_private?.cellsByDay,
          );
          state.rangeIndex_private = oa;
          gt.style.setProperty("--usage-tab-index", String(state.rangeIndex_private));
          gt.querySelectorAll("button").forEach((un, hn) => {
            un.classList.toggle("is-on", hn === state.rangeIndex_private);
            un.setAttribute("aria-selected", hn === state.rangeIndex_private ? "true" : "false");
            un.tabIndex = hn === state.rangeIndex_private ? 0 : -1;
          });
          Kt.setAttribute("aria-labelledby", button.id);
          renderUsage(true);
          Kt.scrollTop = 0;
          state.view_private &&
            cardMotion.afterRangeKeyed(
              Kt,
              state.view_private.grid,
              state.view_private.heatwrap,
              bn,
              state.view_private.reusedCells || [],
              state.view_private.addedCells || [],
              state.view_private.removedSerials || [],
              state.pinnedDay_private,
              state.view_private.todaySerial,
            );
        }),
        gt.append(button),
        button
      );
    });
    state.refreshLabels_private = () => {
      state.card_private.setAttribute("aria-label", state.copy_private.title);
      bt.textContent = state.copy_private.title;
      gt.setAttribute("aria-label", state.copy_private.range);
      Rt.forEach((Bt, oa) => {
        Bt.textContent = state.copy_private.shortRanges[oa];
        Bt.setAttribute("aria-label", state.copy_private.ranges[oa]);
      });
      syncLabels();
    };
    state.scope_private.listen(gt, "keydown", navigateHorizontalTabs);
    const rt = "claude-suite-usage-collapsed";
    let It = false;
    try {
      It = env.localStorage?.getItem(rt) === "1";
    } catch {}
    state.collapseButton_private = doc.createElement("button");
    state.collapseButton_private.type = "button";
    state.collapseButton_private.className = "csb-usage-collapse";
    state.collapseButton_private.setAttribute("data-csb-usage-collapse", "1");
    state.collapseButton_private.setAttribute("aria-controls", "csb-usage-details");
    state.collapseButton_private.append(
      createSvgEl(
        doc,
        {
          viewBox: "0 0 16 16",
          width: 13,
          height: 13,
          fill: "none",
          stroke: "currentColor",
          "stroke-width": 1.6,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "aria-hidden": "true",
        },
        [
          [
            "path",
            {
              d: "M4.5 6.25 8 9.75l3.5-3.5",
            },
          ],
        ],
      ),
    );
    const Dt = doc.createElement("div");
    Dt.className = "csb-usage-head-right";
    Dt.append(gt, state.collapseButton_private);
    container.append(bt, Dt);
    const Ot = doc.createElement("div");
    Ot.className = "csb-usage-body-wrap";
    Ot.id = "csb-usage-details";
    const warning = doc.createElement("div");
    warning.className = "csb-usage-warning";
    warning.setAttribute("role", "status");
    warning.hidden = true;
    const Kt = doc.createElement("div");
    Kt.className = "csb-usage-body";
    Kt.id = "csb-usage-results";
    Kt.setAttribute("role", "tabpanel");
    Kt.tabIndex = 0;
    Kt.setAttribute("aria-labelledby", `csb-usage-range-${state.rangeIndex_private}`);
    state.scope_private.listen(Kt, "scroll", hideTip, {
      passive: true,
    });
    Ot.append(Kt);
    state.tooltip_private = doc.createElement("div");
    state.tooltip_private.className = "csb-usage-tip";
    state.tooltip_private.setAttribute("aria-hidden", "true");
    state.card_private.append(state.heatmapButton_private, warning, container, Ot, state.tooltip_private);
    updateStorageNotice();
    state.scope_private.listen(state.card_private, "keydown", (event) => {
      event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing ||
        (!state.pinnedDay_private && !state.activeTip_private && !state.expanded_private) ||
        (event.preventDefault(),
        event.stopPropagation(),
        state.pinnedDay_private
          ? state.view_private?.unpin()
          : state.expanded_private &&
            (setExpanded(false),
            layoutNow(),
            state.heatmapButton_private?.focus({
              preventScroll: true,
            })),
        hideTip());
    });
    const $t = (Bt) => {
        It = Bt;
        state.collapseButton_private.setAttribute("aria-expanded", String(!It));
        syncLabels();
        It &&
          (Ot.contains(doc.activeElement) || gt.contains(doc.activeElement)) &&
          state.collapseButton_private.focus({
            preventScroll: true,
          });
        Ot.inert = It;
        gt.inert = It;
        state.card_private.classList.toggle("is-collapsed", It);
        It && (usageNumbers.stop(), cardMotion.stopRange(), hideTip());
      },
      Fa = (Bt) => {
        state.card_private.classList.remove("is-unfolding");
        $t(Bt);
        try {
          env.localStorage?.setItem(rt, It ? "1" : "0");
        } catch {}
        layoutNow();
      };
    let at = 0,
      midnightTimer = 0;
    // The minute poll can lag a new day by up to 60s (and is skipped while a
    // reply streams), so the day boundary gets its own one-shot timer.
    const armMidnight = () => {
      if (midnightTimer || typeof setTimeout !== "function") return;
      const now = Date.now(),
        date = new Date(now),
        wait = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() - now + 50;
      midnightTimer = setTimeout(
        () => {
          midnightTimer = 0;
          !doc.hidden && !state.card_private?.classList.contains("is-hidden") && renderUsage(true);
          armMidnight();
        },
        Math.min(2147483647, Math.max(1000, wait)),
      );
    };
    const startRefresh = () => {
      if (at || cse.paused?.() || typeof setInterval !== "function") return;
      armMidnight();
      at = setInterval(() => {
        !doc.hidden &&
          !stream?.isStreaming?.() &&
          !state.card_private?.classList.contains("is-hidden") &&
          renderUsage(true);
      }, 6e4);
    };
    const stopRefresh = () => {
      if (!at) return;
      clearInterval(at);
      at = 0;
      midnightTimer && clearTimeout(midnightTimer);
      midnightTimer = 0;
    };
    state.scope_private.own(stopRefresh);
    const refreshActivity = () => {
      if (cse.paused?.() || doc.visibilityState === "hidden") stopRefresh();
      else {
        !state.card_private?.classList.contains("is-hidden") && !stream?.isStreaming?.() && renderUsage(true);
        startRefresh();
      }
    };
    if (cse.onActivity) state.scope_private.own(cse.onActivity(refreshActivity));
    else state.scope_private.listen(doc, "visibilitychange", refreshActivity);
    if (doc.visibilityState !== "hidden") startRefresh();
    return (
      state.scope_private.listen(state.collapseButton_private, "click", (event) => {
        event.stopPropagation();
        Fa(!It);
      }),
      state.scope_private.listen(container, "click", (event) => {
        It && !gt.contains(event.target) && Fa(false);
      }),
      $t(It),
      state.refreshLabels_private(),
      state.scope_private.listen(
        doc,
        "pointerdown",
        (event) => {
          !state.expanded_private ||
            !state.card_private ||
            (event?.target?.nodeType && state.card_private.contains(event.target)) ||
            (setExpanded(false), hideTip(), layoutNow());
        },
        true,
      ),
      renderUsage(true),
      state.card_private
    );
  }
  return mountCard;
}
