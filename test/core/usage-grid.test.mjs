import test from "node:test";
import assert from "node:assert/strict";
import initCalendar from "../../src/usage/calendar.js";
import initLedger from "../../src/usage/ledger.js";
const ledger = initLedger({});
const { usageCalendarWindow, usageHeatmapGrid, usageHeatWeeksFor, nextUsageDate } = initCalendar(ledger);
test("heatmap respects minimum width and label clearance across leap day and year boundaries", () => {
  assert.equal(usageHeatWeeksFor(0, 2), 18);
  assert.equal(usageHeatWeeksFor(1, 2), 8);
  assert.equal(usageHeatWeeksFor(98, 2), 10);
  assert.equal(usageHeatWeeksFor(80, -1), 10);
  for (const day of [new Date(2024, 1, 29), new Date(2025, 0, 1), new Date(2025, 2, 31)]) {
    const today = ledger.daySerial(day);
    for (const weeks of [8, 10, 18]) {
      const grid = usageHeatmapGrid(today, weeks);
      assert.equal(grid.gridStart + grid.count - 1, today);
      assert.equal(new Date(ledger.serialToMs(grid.gridStart)).getDay(), 0);
      assert.ok(
        grid.months.length > 0 &&
          grid.months.every(({ col }, i, a) => col < weeks - 1 && (!i || col - a[i - 1].col >= 3)),
      );
    }
    const labels = [0, 1, 2, 3, 4, 5, 6];
    assert.equal(usageCalendarWindow(today, 7, labels).headings[0], day.getDay());
    assert.equal(usageCalendarWindow(today, 30, labels).headings[0], 1);
  }
});
test("date keyboard navigation respects column edges, RTL and incomplete last weeks", () => {
  for (const [pos, key, next, rtl = false] of [
    [6, "ArrowDown", 6],
    [0, "ArrowUp", 0],
    [8, "ArrowUp", 7],
    [7, "ArrowDown", 8],
    [9, "ArrowDown", 9],
    [8, "ArrowLeft", 1],
    [1, "ArrowLeft", 8, true],
    [1, "ArrowRight", 8],
    [8, "ArrowRight", 1, true],
    [8, "ArrowRight", 8],
    [0, "ArrowLeft", 0],
    [4, "Home", 0],
    [4, "End", 9],
    [3, "Enter", 3],
  ])
    assert.equal(nextUsageDate(pos, key, 10, rtl), next);
});
