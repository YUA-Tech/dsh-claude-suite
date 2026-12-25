export default function initStats(commonModule, ledgerModule, calendarModule) {
  const { asMs } = commonModule,
    { USAGE_HEAT_WEEKS } = calendarModule,
    { daySerial, serialToMs } = ledgerModule,
    USAGE_HEATMAP_DAYS = Object.freeze([null, 30, 7]);
  function computeUsageStats(rows, range, ledger, now = Date.now(), weeks = USAGE_HEAT_WEEKS) {
    const today = daySerial(now), weekStart = today - 7;
    let windowDays = USAGE_HEATMAP_DAYS[range] || 1;
    let windowStart = today - windowDays + 1;
    let newest = 0;
    const byDay = new Map(),
      tokByDay = new Map(),
      activeDays = new Set(),
      hourCounts = new Int32Array(24);
    let count = 0,
      tokens = 0,
      messages = 0,
      allCount = 0,
      todayCount = 0,
      week7Count = 0,
      coverTapped = 0;
    const history = new Map(), sessionsByDay = new Map(),
      seenIds = new Set(),
      dailyData = ledger.days,
      sessions = ledger.sessions,
      clearedAt = Number(ledger?.clearedAt) || 0;
    for (const index of Object.keys(dailyData)) {
      const entry = Number(index),
        timestamp = dailyData[index],
        amount = Number(timestamp?.tok) || 0;
      if (!Number.isSafeInteger(entry) || entry > today) continue;
      if (amount > 0) tokByDay.set(entry, amount);
      if (!range) windowStart = Math.min(windowStart, entry);
      for (const [id, value] of Object.entries(timestamp?.s || {})) {
        if (!(value > 0)) continue;
        if (!history.has(id)) history.set(id, new Map());
        history.get(id).set(entry, Number(value));
      }
    }
    for (let index = 0; index < rows.length; index++) {
      const entry = rows[index],
        timestamp = asMs(entry.updatedAt);
      if (timestamp <= 0) continue;
      const days = history.get(entry.id);
      const tracked = !!sessions[entry.id] || !!days;
      if (clearedAt > 0 && timestamp <= clearedAt && !tracked) continue;
      seenIds.add(entry.id);
      const updated = new Date(timestamp),
        serial = Math.floor(
          Date.UTC(updated.getFullYear(), updated.getMonth(), updated.getDate()) / 864e5,
        );
      if (!Number.isFinite(serial) || serial > today) continue;
      if (!range) windowStart = Math.min(windowStart, serial);
      newest = Math.max(newest, timestamp);
      allCount++;
      let sessionTokens = days?.get(serial) || 0;
      let latest = serial, retained = 0;
      // Daily drill-down can list a session on multiple dates. Totals count it once.
      const title = typeof entry.displayTitle === "string" ? entry.displayTitle : "";
      for (const [day, tok] of days || []) {
        retained += tok;
        if (day === serial) continue;
        latest = Math.max(latest, day);
        if (!sessionsByDay.has(day)) sessionsByDay.set(day, []);
        sessionsByDay.get(day).push({id: entry.id, ms: timestamp, tok, title});
      }
      if (latest === today) todayCount++;
      if (latest > weekStart) week7Count++;
      tracked
        ? (coverTapped += 1)
        : entry.tokens > 0 &&
          ((sessionTokens = entry.tokens), tokByDay.set(serial, (tokByDay.get(serial) || 0) + sessionTokens));
      // Add only the cumulative balance missing from the retained daily
      // buckets. Never assign an old balance to today or to a short range.
      if (!range && tracked) {
        const cumulative = Math.max(sessions[entry.id]?.tok || 0, entry.tokens || 0);
        tokens += Math.max(0, cumulative - retained);
      }
      const item = {
          id: entry.id,
          ms: timestamp,
          tok: sessionTokens,
          title,
        },
        group = sessionsByDay.get(serial);
      (group ? group.push(item) : sessionsByDay.set(serial, [item]),
        (range === 0 || (latest >= windowStart)) &&
          ((count += 1),
          (messages += entry.messages),
          (hourCounts[updated.getHours()] += 1)));
    }
    // Include deleted sessions whose usage was explicitly retained in the ledger.
    for (const [retainedId, info] of Object.entries(sessions)) {
      if (seenIds.has(retainedId) || !info?.retained) continue;
      const days = history.get(retainedId);
      const savedAt = info.at || 0;
      let latest = -Infinity,
        retainedTok = 0;
      if (days?.size) {
        for (const [day, tok] of days) {
          retainedTok += tok;
          latest = Math.max(latest, day);
          const dayMs = savedAt || (typeof serialToMs === "function" ? serialToMs(day) : day * 864e5);
          if (!sessionsByDay.has(day)) sessionsByDay.set(day, []);
          sessionsByDay.get(day).push({ id: retainedId, ms: dayMs, tok, title: "", retained: true });
        }
      } else if (savedAt > 0) {
        const serial = daySerial(savedAt);
        if (Number.isFinite(serial) && serial <= today) {
          latest = serial;
          if (!range) windowStart = Math.min(windowStart, serial);
          if (!sessionsByDay.has(serial)) sessionsByDay.set(serial, []);
          sessionsByDay.get(serial).push({ id: retainedId, ms: savedAt, tok: 0, title: "", retained: true });
        }
      }
      if (!Number.isFinite(latest)) continue;
      if (savedAt > 0) newest = Math.max(newest, savedAt);
      allCount++;
      if ((info.tok || 0) > 0 || retainedTok > 0) coverTapped += 1;
      if (latest === today) todayCount++;
      if (latest > weekStart) week7Count++;
      if (range === 0 || latest >= windowStart) count += 1;
      if (!range) {
        tokens += Math.max(0, (info.tok || 0) - retainedTok);
      }
    }
    for (const [day, total] of tokByDay) {
      byDay.set(day, 0);
      if (!range || day >= windowStart) tokens += total;
    }
    for (const [day, items] of sessionsByDay) byDay.set(day, items.length);
    for (const day of byDay.keys()) if (!range || day >= windowStart) activeDays.add(day);
    if (!range) windowDays = today - windowStart + 1;
    const sortedDays = [...byDay.keys()].sort((index, entry) => index - entry);
    let current = 0,
      streakStart = 0;
    const yesterday = today - 1;
    if (byDay.has(today) || byDay.has(yesterday)) {
      let index = byDay.has(today) ? today : yesterday;
      for (; byDay.has(index);) ((current += 1), (index -= 1));
      streakStart = index + 1;
    }
    let longest = 0,
      run = 0,
      previousDay = null,
      longestFrom = 0,
      longestTo = 0;
    for (let index = 0; index < sortedDays.length; index++) {
      const entry = sortedDays[index];
      ((run = previousDay !== null && entry === previousDay + 1 ? run + 1 : 1),
        run > longest &&
          ((longest = run), (longestFrom = entry - run + 1), (longestTo = entry)),
        (previousDay = entry));
    }
    let peakHour = 0;
    for (let index = 1; index < 24; index++) hourCounts[index] > hourCounts[peakHour] && (peakHour = index);
    return {
      count,
      days: activeDays.size,
      current,
      longest,
      peak: hourCounts[peakHour] > 0 ? peakHour : -1,
      hourCount: hourCounts[peakHour] > 0 ? hourCounts[peakHour] : 0,
      newest,
      tokens,
      messages,
      byDay,
      tokByDay,
      windowDays,
      windowStart,
      allCount,
      todayCount,
      week7Count,
      allDays: byDay.size,
      streakStart,
      longestFrom,
      longestTo,
      coverTapped,
      coverTotal: allCount,
      sessionsByDay,
      todayTok: tokByDay.get(today) || 0,
    };
  }
  return {
    computeUsageStats,
    USAGE_HEATMAP_DAYS,
  };
}
