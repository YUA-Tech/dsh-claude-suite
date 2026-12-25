export default function initCalendar(ledgerModule) {
  const { serialToMs } = ledgerModule,
    USAGE_HEAT_WEEKS = 18,
    USAGE_HEAT_MIN_WEEKS = 8,
    USAGE_HEAT_MIN_CELL = 8;
  // How many week columns fit `inner` px of grid width without a cell dropping
  // below the minimum size. Unknown width keeps the full window.
  function usageHeatWeeksFor(inner, gap, max = USAGE_HEAT_WEEKS) {
    if (!(inner > 0)) return max;
    const g = gap >= 0 ? gap : 0,
      fit = Math.floor((inner + g) / (USAGE_HEAT_MIN_CELL + g));
    return Math.max(USAGE_HEAT_MIN_WEEKS, Math.min(max, fit));
  }
  function usageHeatmapGrid(today, weeks = USAGE_HEAT_WEEKS, monthFormatter = null) {
    const todayWeekday = new Date(serialToMs(today)).getDay(),
      gridStart = today - todayWeekday - (weeks - 1) * 7,
      count = today - gridStart + 1,
      months = [];
    let V = -1,
      f = -99;
    for (let index = 0; index < weeks; index += 1) {
      const N = gridStart + index * 7,
        X = Math.min(N + 6, today);
      let q = -1;
      if (index === 0) q = N;
      else
        for (let s = N; s <= X; s += 1)
          if (new Date(serialToMs(s)).getDate() === 1) {
            q = s;
            break;
          }
      if (q < 0) continue;
      const date = new Date(serialToMs(q)),
        month = date.getMonth();
      if (month === V) continue;
      const _ = monthFormatter ? monthFormatter.format(date) : `${month + 1}月`;
      if (index - f < 3) {
        months.length === 1 &&
          months[0].col === 0 &&
          index <= 2 &&
          ((months[0] = {
            col: index,
            label: _,
          }),
          (V = month),
          (f = index));
        continue;
      }
      (index >= weeks - 1 && weeks > 4) ||
        (months.push({
          col: index,
          label: _,
        }),
        (V = month),
        (f = index));
    }
    return {
      gridStart,
      weeks,
      count,
      todayWeekday,
      months,
    };
  }
  function usageCalendarWindow(firstDay, dayCount, weekdays) {
    const weekday = new Date(serialToMs(firstDay)).getDay(),
      singleWeek = dayCount === 7,
      lead = singleWeek ? 0 : (weekday + 6) % 7;
    return {
      lead,
      weeks: Math.ceil((lead + dayCount) / 7),
      headings: weekdays.map((I, V) => weekdays[((singleWeek ? weekday : 1) + V) % 7]),
    };
  }
  function nextUsageDate(position, key, count, rtl = !1) {
    if (key === "Home") return 0;
    if (key === "End") return count - 1;
    let nextPosition = position;
    return (
      key === "ArrowUp"
        ? position % 7 > 0 && (nextPosition -= 1)
        : key === "ArrowDown"
          ? position % 7 < 6 && position + 1 < count && (nextPosition += 1)
          : (key === "ArrowLeft" || key === "ArrowRight") &&
            (nextPosition += (key === "ArrowRight") !== rtl ? 7 : -7),
      nextPosition >= 0 && nextPosition < count ? nextPosition : position
    );
  }
  return {
    usageHeatmapGrid,
    usageHeatWeeksFor,
    usageCalendarWindow,
    nextUsageDate,
    USAGE_HEAT_WEEKS,
    USAGE_HEAT_MIN_WEEKS,
    USAGE_HEAT_MIN_CELL,
  };
}
