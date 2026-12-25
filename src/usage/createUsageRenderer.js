export function createUsageRenderer({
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
  setExpanded,
  layoutNow,
}) {
  function renderUsage(force = false) {
    if (!state.card_private) return;
    if (force) clearUsageTimer();
    if (!force && stream?.isStreaming?.()) {
      const csNow = Date.now();
      if (csNow - state.lastRender_private < 180) {
        state.renderTimer_private ||
          (state.renderTimer_private = setTimeout(
            () => {
              state.renderTimer_private = 0;
              renderUsage(false);
            },
            180 - (csNow - state.lastRender_private),
          ));
        return;
      }
      state.lastRender_private = csNow;
    }
    const body = state.card_private.querySelector(".csb-usage-body");
    if (!body) return;
    const rows = usageStore.getRows(),
      ledgerData = ledger.load(),
      hasRetained = Object.values(ledgerData.sessions || {}).some((item) => item?.retained),
      hasData = rows.length > 0 || hasRetained,
      now = Date.now(),
      today = daySerial(now),
      renderKey =
        usageStore.getRevision() + "|" + today + "|" + state.rangeIndex_private + "|" + state.weeks_private;
    if (hasData) {
      clearEmptyTimer();
      state.emptyConfirmed_private = false;
    } else if (state.view_private && !state.emptyConfirmed_private) {
      // Keep the grid on screen through a transient empty list.
      state.emptyTimer_private ||
        (state.emptyTimer_private = setTimeout(() => {
          state.emptyTimer_private = 0;
          state.emptyConfirmed_private = true;
          renderUsage(true);
        }, USAGE_EMPTY_GRACE_MS));
      return;
    }
    if (!force && renderKey === state.renderKey_private) return;
    if (((state.renderKey_private = renderKey), (state.layoutCache_private = null), !hasData)) {
      resetDetails();
      cardMotion.stopRange();
      hideTip();
      state.pinnedDay_private = 0;
      state.stats_private = null;
      state.card_private.classList.remove("is-pinned");
      state.summary_private.textContent = state.copy_private.title;
      state.rangeLabel_private.textContent = "";
      body.textContent = state.copy_private.empty;
      body.classList.add("is-empty");
      return;
    }
    body.classList.remove("is-empty");
    const stats = computeUsageStats(rows, state.rangeIndex_private, ledgerData, now, state.weeks_private),
      calendarGrid = usageHeatmapGrid(today, state.weeks_private, state.copy_private.monthShort),
      rangeLabel =
        state.rangeIndex_private === 0
          ? state.copy_private.recentWeeks(calendarGrid.weeks)
          : state.copy_private.recentDays(stats.windowDays);
    state.stats_private = stats;
    const formatCount = (value) => String(Math.round(value)),
      formatTokens = (value) => formatTokenCount(Math.round(value)),
      hasTokens = stats.tokens > 0,
      showTokens = stats.tokByDay.size > 0 || state.view_private?.stats.entries.length === 4;
    state.summary_private &&
      state.rangeLabel_private &&
      ((state.summary_private.textContent = hasTokens
        ? formatTokenCount(stats.tokens) + " tok"
        : state.copy_private.sessionCount(stats.count)),
      (state.rangeLabel_private.textContent =
        stats.todayTok > 0
          ? state.copy_private.todayCount(formatTokenCount(stats.todayTok))
          : stats.current > 0
            ? state.copy_private.streakDays(stats.current)
            : rangeLabel));
    const metrics = [];
    showTokens &&
      metrics.push({
        key: "tokens",
        label: state.copy_private.tokensLabel,
        num: hasTokens ? stats.tokens : null,
        fmt: formatTokens,
        tip: hasTokens
          ? [
              state.copy_private.todayCount(formatTokenCount(stats.todayTok)),
              state.copy_private.tokenCoverage(stats.coverTapped, stats.coverTotal),
            ].join(" · ")
          : state.copy_private.noTokens,
      });
    metrics.push({
      key: "sessions",
      label: state.copy_private.sessionsLabel,
      num: stats.count,
      fmt: formatCount,
      tip: [
        state.copy_private.todayCount(stats.todayCount),
        state.copy_private.weekCount(stats.week7Count),
        state.copy_private.allCount(stats.allCount),
        stats.messages > 0 && state.copy_private.messages(formatTokenCount(stats.messages)),
        stats.peak >= 0 && state.copy_private.peak(stats.peak),
        stats.newest > 0 &&
          state.copy_private.latest(relativeUsageDate(state.copy_private, stats.newest, now)),
      ]
        .filter(Boolean)
        .join(" · "),
    });
    metrics.push({
      key: "active",
      label: state.copy_private.activeLabel,
      num: stats.days,
      fmt: formatCount,
      unit: state.copy_private.dayUnit,
      tip:
        state.rangeIndex_private === 0
          ? state.copy_private.activeDays(stats.allDays)
          : [
              state.copy_private.recentDays(stats.windowDays),
              state.copy_private.activeDays(stats.days),
              state.copy_private.allCount(stats.allDays),
            ].join(" · "),
    });
    metrics.push({
      key: "streak",
      label: state.copy_private.streakLabel,
      num: stats.current,
      fmt: formatCount,
      unit: state.copy_private.dayUnit,
      tip: usageStreakText(state.copy_private, stats),
    });
    const dailyTokens = [];
    for (const [day, tokens] of stats.tokByDay)
      tokens > 0 && day >= calendarGrid.gridStart && day <= today && dailyTokens.push(tokens);
    dailyTokens.sort((left, right) => left - right);
    const tokenCeiling =
        dailyTokens.length >= 8
          ? dailyTokens[Math.min(dailyTokens.length - 1, Math.floor(0.95 * (dailyTokens.length - 1)))]
          : dailyTokens[dailyTokens.length - 1] || 0,
      useTokenScale = dailyTokens.length > 0 && tokenCeiling > 0,
      heatLevel = (sessions, tokens) => {
        if (useTokenScale && tokens > 0) {
          const ratio = Math.min(1, tokens / tokenCeiling);
          return Math.max(1, Math.min(5, Math.ceil(Math.pow(ratio, 0.78) * 5)));
        }
        return sessions <= 0
          ? 0
          : sessions === 1
            ? 1
            : sessions === 2
              ? 2
              : sessions <= 4
                ? 3
                : sessions <= 7
                  ? 4
                  : 5;
      },
      updateCell = (cell, serial) => {
        const sessions = stats.byDay.get(serial) || 0,
          tokens = stats.tokByDay.get(serial) || 0,
          level = heatLevel(sessions, tokens),
          outsideRange = state.rangeIndex_private !== 0 && serial < stats.windowStart,
          label = [
            state.copy_private.dateWithWeekday.format(serialToMs(serial)),
            serial === today && state.copy_private.today,
            sessions > 0
              ? state.copy_private.sessionCount(sessions)
              : tokens
                ? state.copy_private.usageOnly
                : state.copy_private.noSessions,
            tokens > 0
              ? formatTokenCount(tokens) + " tok"
              : sessions > 0 && state.copy_private.tokenUnavailable,
          ]
            .filter(Boolean)
            .join(" · "),
          levelClass = level === 0 ? "" : "l" + level;
        cell.dataset.level !== levelClass &&
          (cell.dataset.level && cell.classList.remove(cell.dataset.level),
          levelClass && cell.classList.add(levelClass),
          (cell.dataset.level = levelClass));
        cell.classList.toggle("is-out-range", outsideRange);
        cell.getAttribute("aria-label") !== label && cell.setAttribute("aria-label", label);
      },
      captionLabel =
        rangeLabel +
        " · " +
        (useTokenScale ? state.copy_private.tokenScale : state.copy_private.sessionScale),
      reuseGrid =
        state.view_private?.todaySerial === today &&
        state.view_private.gridStart === calendarGrid.gridStart &&
        body.contains(state.view_private.heatwrap),
      activeElement = doc.activeElement,
      previousStats = state.view_private?.stats,
      focusedMetric = previousStats?.entries.find((Xe) => Xe.el === activeElement)?.key,
      reuseStats = previousStats?.entries.length === metrics.length,
      statsView = reuseStats ? previousStats : (usageNumbers.stop(), createStats(metrics));
    if (reuseGrid) {
      reuseStats
        ? updateStats(statsView, metrics)
        : (state.view_private.stats.row.replaceWith(statsView.row),
          (state.view_private.stats = statsView),
          focusedMetric &&
            statsView.entries
              .find((Xe) => Xe.key === focusedMetric)
              ?.el.focus({
                preventScroll: true,
              }));
      state.view_private.copy !== state.copy_private &&
        ((state.view_private.copy = state.copy_private),
        renderMonths(doc, state.view_private.monthAxis, calendarGrid.months, calendarGrid.weeks),
        renderWeekdays(doc, state.view_private.weekdayAxis, state.copy_private.weekdays),
        (state.view_private.legendLess.textContent = state.copy_private.low),
        (state.view_private.legendMore.textContent = state.copy_private.high));
      state.view_private.caption.textContent !== rangeLabel &&
        (state.view_private.caption.textContent = rangeLabel);
      state.view_private.caption.getAttribute("aria-label") !== captionLabel &&
        state.view_private.caption.setAttribute("aria-label", captionLabel);
      for (const { cell, serial } of state.view_private.cells) updateCell(cell, serial);
      state.pinnedDay_private
        ? state.view_private.showDayline(state.pinnedDay_private, false)
        : state.view_private.clearDayline();
      state.activeTip_private && refreshTip();
      return;
    }
    const focusedDay =
        state.view_private?.cells.find((Xe) => Xe.cell === activeElement)?.serial ??
        (state.view_private?.dayline.contains(activeElement) && state.pinnedDay_private
          ? state.pinnedDay_private
          : undefined),
      previousView =
        state.view_private && body.contains(state.view_private.heatwrap) ? state.view_private : null;
    previousView ? cardMotion.stop("details") : resetDetails();
    reuseStats && updateStats(statsView, metrics);
    hideTip();
    state.pinnedDay_private &&
      (state.pinnedDay_private < calendarGrid.gridStart || state.pinnedDay_private > today) &&
      ((state.pinnedDay_private = 0), state.card_private.classList.remove("is-pinned"));
    const { gridStart, weeks, months } = calendarGrid;
    let heatwrap,
      monthAxis,
      weekdayAxis,
      heatgrid,
      grid,
      dayline,
      dayinner,
      legend,
      caption,
      legendLess,
      legendMore,
      calendar,
      cells,
      indexByCell,
      cellsByDay,
      tabStop,
      selectedCell,
      clearDayline,
      unpin,
      showDayline,
      cellTipPayload;
    const reusedCells = [],
      addedCells = [],
      removedSerials = [];
    if (previousView) {
      ({
        heatwrap,
        monthAxis,
        weekdayAxis,
        heatgrid,
        grid,
        dayline,
        dayinner,
        legend,
        caption,
        legendLess,
        legendMore,
        calendar,
        clearDayline,
        unpin,
        showDayline,
        cellTipPayload,
      } = previousView);
      const previousCells = previousView.cellsByDay || new Map();
      renderMonths(doc, monthAxis, months, weeks);
      renderWeekdays(doc, weekdayAxis, state.copy_private.weekdays);
      grid.style.setProperty("--usage-cols", String(weeks));
      legendLess.textContent !== state.copy_private.low && (legendLess.textContent = state.copy_private.low);
      legendMore.textContent !== state.copy_private.high &&
        (legendMore.textContent = state.copy_private.high);
      caption.textContent !== rangeLabel && (caption.textContent = rangeLabel);
      caption.getAttribute("aria-label") !== captionLabel && caption.setAttribute("aria-label", captionLabel);
      reuseStats || previousView.stats.row.replaceWith(statsView.row);
      cells = [];
      indexByCell = new Map();
      cellsByDay = new Map();
      const orderedButtons = [];
      tabStop = null;
      selectedCell = null;
      const visibleDays = new Set();
      for (let serial = gridStart; serial <= today; serial += 1) {
        visibleDays.add(serial);
        const existing = previousCells.get(serial);
        let entry;
        if (existing) {
          const cell = existing.cell,
            pinned = state.pinnedDay_private === serial,
            isToday = serial === today;
          cell.classList.toggle("is-sel", pinned);
          cell.classList.toggle("is-today", isToday);
          const pressed = pinned ? "true" : "false";
          cell.getAttribute("aria-pressed") !== pressed && cell.setAttribute("aria-pressed", pressed);
          const tabIndex = isToday ? 0 : -1;
          cell.tabIndex !== tabIndex && (cell.tabIndex = tabIndex);
          updateCell(cell, serial);
          entry = existing;
          reusedCells.push(entry);
        } else {
          const button = doc.createElement("button");
          button.type = "button";
          const pinned = state.pinnedDay_private === serial;
          button.className =
            "csb-usage-cell" + (pinned ? " is-sel" : "") + (serial === today ? " is-today" : "");
          updateCell(button, serial);
          button.tabIndex = serial === today ? 0 : -1;
          button.dataset.day = String(serial);
          button.setAttribute("aria-pressed", pinned ? "true" : "false");
          entry = {
            cell: button,
            serial,
            anchor: {
              el: button,
              text: () => cellTipPayload(serial),
              below: false,
            },
          };
          addedCells.push(entry);
        }
        entry.cell.tabIndex === 0 && (tabStop = entry.cell);
        state.pinnedDay_private === serial && (selectedCell = entry.cell);
        indexByCell.set(entry.cell, cells.length);
        cellsByDay.set(serial, entry);
        cells.push(entry);
        orderedButtons.push(entry.cell);
      }
      const retainedButtons = new Set(orderedButtons);
      for (let index = grid.children.length - 1; index >= 0; index -= 1) {
        const button = grid.children[index];
        retainedButtons.has(button) || button.remove();
      }
      let cursor = grid.children[0] || null;
      for (let index = 0; index < orderedButtons.length; index += 1) {
        const button = orderedButtons[index];
        cursor === button ? (cursor = cursor.nextElementSibling) : grid.insertBefore(button, cursor);
      }
      for (const serial of previousCells.keys()) visibleDays.has(serial) || removedSerials.push(serial);
      if (
        (previousView.syncCells(cells, indexByCell, tabStop, selectedCell),
        state.pinnedDay_private
          ? selectedCell
            ? showDayline(state.pinnedDay_private, false)
            : ((state.pinnedDay_private = 0), clearDayline())
          : clearDayline(),
        (state.view_private = {
          ...previousView,
          todaySerial: today,
          gridStart,
          stats: statsView,
          copy: state.copy_private,
          cells,
          cellsByDay,
          reusedCells,
          addedCells,
          removedSerials,
        }),
        focusedDay !== undefined)
      ) {
        const Ha =
          cellsByDay.get(focusedDay)?.cell ??
          (focusedDay < gridStart ? cells[0]?.cell : cells[cells.length - 1]?.cell) ??
          tabStop;
        Ha &&
          doc.activeElement !== Ha &&
          Ha.focus({
            preventScroll: true,
          });
      } else if (focusedMetric) {
        const Lt = statsView.entries.find((Ha) => Ha.key === focusedMetric)?.el;
        Lt &&
          doc.activeElement !== Lt &&
          Lt.focus({
            preventScroll: true,
          });
      }
      return;
    }
    heatwrap = doc.createElement("div");
    heatwrap.className = "csb-usage-heatwrap";
    monthAxis = doc.createElement("div");
    monthAxis.className = "csb-usage-months";
    monthAxis.setAttribute("aria-hidden", "true");
    renderMonths(doc, monthAxis, months, weeks);
    heatgrid = doc.createElement("div");
    heatgrid.className = "csb-usage-heatgrid";
    weekdayAxis = doc.createElement("div");
    weekdayAxis.className = "csb-usage-axis";
    weekdayAxis.setAttribute("aria-hidden", "true");
    renderWeekdays(doc, weekdayAxis, state.copy_private.weekdays);
    grid = doc.createElement("div");
    grid.className = "csb-usage-heat";
    grid.style.setProperty("--usage-cols", String(weeks));
    cells = [];
    indexByCell = new Map();
    cellsByDay = new Map();
    tabStop = null;
    selectedCell = null;
    dayline = doc.createElement("div");
    dayline.className = "csb-usage-dayline";
    dayinner = doc.createElement("div");
    dayinner.className = "csb-usage-dayinner";
    dayline.append(dayinner);
    clearDayline = () => {
      state.layoutCache_private = null;
      cardMotion.stop("details");
      dayline.classList.remove("is-show");
      dayline.setAttribute("aria-hidden", "true");
      dayline.inert = true;
    };
    unpin = () => {
      if (!state.pinnedDay_private) return;
      const Xe = selectedCell || grid.querySelector(`[data-day="${state.pinnedDay_private}"]`),
        ot = dayline.contains(doc.activeElement);
      state.pinnedDay_private = 0;
      selectedCell &&
        (selectedCell.classList.remove("is-sel"),
        selectedCell.setAttribute("aria-pressed", "false"),
        (selectedCell = null));
      clearDayline();
      state.card_private?.classList.remove("is-pinned");
      ot && Xe && Xe.focus();
    };
    showDayline = (Xe, ot = true) => {
      state.layoutCache_private = null;
      const ta = state.stats_private.byDay.get(Xe) || 0,
        Ft = state.stats_private.tokByDay.get(Xe) || 0,
        da = (state.stats_private.sessionsByDay.get(Xe) || [])
          .slice()
          .sort((ba, ka) => ka.tok - ba.tok || ka.ms - ba.ms),
        Lt = dayline.classList.contains("is-show"),
        Ha = serialToMs(Xe);
      let ua = dayinner.querySelector(".csb-usage-dayhead");
      if (!ua) {
        ua = doc.createElement("div");
        ua.className = "csb-usage-dayhead";
        const container = doc.createElement("div");
        container.className = "csb-usage-dayhead-info";
        const ka = doc.createElement("span");
        ka.className = "csb-usage-dayhead-date";
        const an = doc.createElement("span");
        an.className = "csb-usage-dayhead-meta";
        container.append(ka, an);
        const button = doc.createElement("button");
        button.type = "button";
        button.className = "csb-usage-dayclose";
        button.appendChild(
          createSvgEl(
            doc,
            {
              width: 11,
              height: 11,
              viewBox: "0 0 16 16",
              fill: "none",
              stroke: "currentColor",
              "stroke-width": 1.8,
              "stroke-linecap": "round",
            },
            [
              [
                "path",
                {
                  d: "M4.5 4.5l7 7M11.5 4.5l-7 7",
                },
              ],
            ],
          ),
        );
        button.addEventListener("click", () => {
          unpin();
          hideTip();
        });
        ua.append(container, button);
        dayinner.append(ua);
      }
      const _a = ua.querySelector(".csb-usage-dayclose");
      _a.getAttribute("aria-label") !== state.copy_private.dismissDate &&
        ((_a.title = state.copy_private.dismissDate + " (Esc)"),
        _a.setAttribute("aria-label", state.copy_private.dismissDate));
      const vn =
          state.copy_private.dateWithWeekday.format(Ha) +
          (Xe === today ? " · " + state.copy_private.today : ""),
        Nn =
          (Ft > 0 ? formatTokenCount(Ft) + " tok · " : "") +
          (ta > 0
            ? state.copy_private.sessionCount(ta)
            : Ft
              ? state.copy_private.usageOnly
              : state.copy_private.noSessions),
        Za = ua.querySelector(".csb-usage-dayhead-date"),
        In = ua.querySelector(".csb-usage-dayhead-meta");
      Za && Za.textContent !== vn && (Za.textContent = vn);
      In && In.textContent !== Nn && (In.textContent = Nn);
      const Pn = dayinner.contains(doc.activeElement) ? doc.activeElement : null,
        as = new Map(
          Array.from(dayinner.querySelectorAll("[data-session-id]"), (ba) => [ba.dataset.sessionId, ba]),
        );
      let fn = ua;
      const Un = da.reduce((ba, ka) => Math.max(ba, ka.tok || 0), 0);
      for (const ba of da.slice(0, 5)) {
        let ka = as.get(ba.id);
        if (!ka) {
          ka = doc.createElement("button");
          ka.type = "button";
          ka.className = "csb-usage-dayitem";
          ka.dataset.sessionId = ba.id;
          const ns = doc.createElement("span");
          ns.className = "csb-usage-dayitem-name";
          const Qa = doc.createElement("span");
          Qa.className = "csb-usage-dayitem-tok";
          ka.append(ns, Qa);
          ka.addEventListener("click", () => {
            if (ka.disabled) return;
            if (spatial) {
              const zn = cse.geometry?.rect ? cse.geometry.rect(ka) : ka.getBoundingClientRect();
              spatial.recordAnchor("session-open", zn, {
                id: ba.id,
              });
            }
            state.expanded_private && (setExpanded(false), hideTip(), layoutNow());
            env.dispatchEvent(
              new CustomEvent("csb-open-session", {
                detail: ba.id,
              }),
            );
          });
        }
        const isRetained = ba.retained === true,
          an = isRetained ? state.copy_private.deletedSession : ba.title || state.copy_private.untitled,
          yn = ba.tok > 0 ? formatTokenCount(ba.tok) : "—",
          hs = Un > 0 && ba.tok > 0 ? Math.max(8, Math.round((ba.tok / Un) * 100)) : 0;
        ka.disabled = isRetained;
        ka.style.setProperty("--u-share", hs + "%");
        ka.firstElementChild.textContent !== an && (ka.firstElementChild.textContent = an);
        ka.lastElementChild.textContent !== yn && (ka.lastElementChild.textContent = yn);
        ka.title =
          (isRetained ? an : state.copy_private.open(an)) +
          (ba.tok > 0 ? " (" + formatTokenCount(ba.tok) + " tok)" : "");
        fn.nextElementSibling !== ka && fn.after(ka);
        fn = ka;
        as.delete(ba.id);
      }
      for (const ba of as.values()) ba.remove();
      let Pa = dayinner.querySelector(".csb-usage-dayempty");
      da.length === 0
        ? (Pa || ((Pa = doc.createElement("div")), (Pa.className = "csb-usage-dayempty"), fn.after(Pa)),
          (Pa.textContent = Ft ? state.copy_private.usageOnly : state.copy_private.emptyDate))
        : Pa?.remove();
      let Rn = dayinner.querySelector(".csb-usage-daymore");
      if (da.length > 5) {
        Rn || ((Rn = doc.createElement("div")), (Rn.className = "csb-usage-daymore"), dayinner.append(Rn));
        const ba = state.copy_private.more(da.length - 5);
        Rn.textContent !== ba && (Rn.textContent = ba);
      } else Rn?.remove();
      Pn?.isConnected &&
        Pn !== doc.activeElement &&
        Pn.focus({
          preventScroll: true,
        });
      Lt && ot && cardMotion.details(dayinner);
      dayline.removeAttribute("aria-hidden");
      dayline.inert = false;
      dayline.classList.add("is-show");
      state.card_private?.classList.add("is-pinned");
    };
    cellTipPayload = (Xe) => {
      const ot = state.stats_private?.byDay.get(Xe) || 0,
        ta = state.stats_private?.tokByDay.get(Xe) || 0,
        Ft = Xe === today,
        da = state.pinnedDay_private === Xe;
      return {
        title: state.copy_private.dateWithWeekday.format(serialToMs(Xe)),
        badge: Ft ? state.copy_private.today : da ? state.copy_private.selected : "",
        badgeKind: Ft ? "today" : da ? "sel" : "",
        metric: ta > 0 ? formatTokenCount(ta) + " tok" : "",
        detail:
          ot > 0
            ? state.copy_private.sessionCount(ot) +
              (ta > 0 ? "" : " · " + state.copy_private.tokenUnavailable)
            : ta
              ? state.copy_private.usageOnly
              : state.copy_private.noSessions,
      };
    };
    const fragment = doc.createDocumentFragment();
    for (let day = gridStart; day <= today; day += 1) {
      const button = doc.createElement("button");
      button.type = "button";
      const pinned = state.pinnedDay_private === day;
      button.className = "csb-usage-cell" + (pinned ? " is-sel" : "") + (day === today ? " is-today" : "");
      updateCell(button, day);
      button.tabIndex = day === today ? 0 : -1;
      button.tabIndex === 0 && (tabStop = button);
      pinned && (selectedCell = button);
      button.dataset.day = String(day);
      button.setAttribute("aria-pressed", pinned ? "true" : "false");
      indexByCell.set(button, cells.length);
      const entry = {
        cell: button,
        serial: day,
        anchor: {
          el: button,
          text: () => cellTipPayload(day),
          below: false,
        },
      };
      cellsByDay.set(day, entry);
      cells.push(entry);
      fragment.append(button);
    }
    grid.append(fragment);
    const cellFromTarget = (target) => {
      const button = target?.closest?.("button.csb-usage-cell");
      if (!button || !grid.contains(button)) return null;
      const index = indexByCell.get(button);
      return index !== undefined ? cells[index] : null;
    };
    grid.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const entry = cellFromTarget(event.target);
      !entry ||
        state.pointerTip_private === entry.anchor ||
        ((state.pointerTip_private = entry.anchor), refreshTip());
    });
    grid.addEventListener("pointerout", (event) => {
      const entry = cellFromTarget(event.target);
      !entry ||
        state.pointerTip_private !== entry.anchor ||
        (event.relatedTarget && entry.cell.contains(event.relatedTarget)) ||
        ((state.pointerTip_private = null), refreshTip());
    });
    grid.addEventListener("focusin", (event) => {
      const entry = cellFromTarget(event.target);
      entry &&
        (tabStop !== entry.cell &&
          (tabStop && (tabStop.tabIndex = -1), (entry.cell.tabIndex = 0), (tabStop = entry.cell)),
        entry.cell.matches(":focus-visible") &&
          ((state.pointerTip_private = null), (state.focusTip_private = entry.anchor), refreshTip()));
    });
    grid.addEventListener("focusout", (event) => {
      const entry = cellFromTarget(event.target);
      !entry || state.focusTip_private !== entry.anchor || ((state.focusTip_private = null), refreshTip());
    });
    grid.addEventListener("click", (event) => {
      const entry = cellFromTarget(event.target);
      if (!entry) return;
      const { cell, serial } = entry;
      if (state.pinnedDay_private === serial) {
        unpin();
        refreshTip();
        return;
      }
      selectedCell &&
        (selectedCell.classList.remove("is-sel"), selectedCell.setAttribute("aria-pressed", "false"));
      state.pinnedDay_private = serial;
      selectedCell = cell;
      cell.classList.add("is-sel");
      cell.setAttribute("aria-pressed", "true");
      showDayline(serial);
      refreshTip();
    });
    grid.addEventListener("keydown", (event) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !dateKeys.has(event.key)
      )
        return;
      const index = indexByCell.get(event.target);
      if (index === undefined) return;
      event.preventDefault();
      const rtl =
          (event.key === "ArrowLeft" || event.key === "ArrowRight") && readStyle(grid).direction === "rtl",
        nextIndex = nextUsageDate(index, event.key, cells.length, rtl);
      nextIndex !== index && cells[nextIndex].cell.focus();
    });
    const syncCells = (newCells, newIndex, newTabStop, newSelection) => {
      cells = newCells;
      indexByCell = newIndex;
      tabStop = newTabStop;
      selectedCell = newSelection;
    };
    if (state.pinnedDay_private) {
      const Xe = selectedCell || grid.querySelector(`[data-day="${state.pinnedDay_private}"]`);
      Xe
        ? ((selectedCell = Xe), showDayline(state.pinnedDay_private))
        : ((state.pinnedDay_private = 0), clearDayline());
    } else clearDayline();
    legend = doc.createElement("div");
    legend.className = "csb-usage-legend";
    caption = doc.createElement("span");
    caption.className = "csb-usage-caption";
    caption.textContent = rangeLabel;
    const labelSpan = doc.createElement("span");
    labelSpan.className = "csb-usage-scale";
    labelSpan.setAttribute("aria-hidden", "true");
    caption.setAttribute("aria-label", captionLabel);
    legendLess = doc.createElement("span");
    legendLess.textContent = state.copy_private.low;
    labelSpan.append(legendLess);
    for (const Xe of ["", "l1", "l2", "l3", "l4", "l5"]) {
      const ot = doc.createElement("span");
      ot.className = "csb-usage-legend-dot" + (Xe ? " " + Xe : "");
      labelSpan.append(ot);
    }
    legendMore = doc.createElement("span");
    legendMore.textContent = state.copy_private.high;
    labelSpan.append(legendMore);
    legend.append(caption, labelSpan);
    heatgrid.append(weekdayAxis, grid);
    heatwrap.append(monthAxis, heatgrid);
    calendar = doc.createElement("div");
    calendar.className = "csb-usage-calendar";
    calendar.append(heatwrap, legend);
    body.replaceChildren(statsView.row, calendar, dayline);
    state.view_private = {
      todaySerial: today,
      gridStart,
      stats: statsView,
      heatwrap,
      monthAxis,
      weekdayAxis,
      heatgrid,
      grid,
      calendar,
      dayline,
      dayinner,
      legend,
      caption,
      copy: state.copy_private,
      legendLess,
      legendMore,
      cells,
      cellsByDay,
      reusedCells,
      addedCells,
      removedSerials,
      clearDayline,
      showDayline,
      unpin,
      cellTipPayload,
      syncCells,
    };
    focusedDay !== undefined
      ? (cells.find((ot) => ot.serial === focusedDay)?.cell ?? tabStop)?.focus({
          preventScroll: true,
        })
      : focusedMetric &&
        statsView.entries
          .find((Xe) => Xe.key === focusedMetric)
          ?.el.focus({
            preventScroll: true,
          });
  }
  return renderUsage;
}
