import test from "node:test";
import assert from "node:assert/strict";
import { dailyRowsFor } from "../../src/lib/seo/site-overview.ts";

const row = (day, clicks) => ({ keys: [day], clicks });
const daily = { startDate: "2026-09-07", endDate: "2026-12-05", rows: [row("2026-09-07", 50), row("2026-11-08", 3), row("2026-12-05", 4)] };

test("overview totals: a longer daily report is cut to the query report's period", () => {
  assert.deepEqual(dailyRowsFor(daily, { startDate: "2026-11-08", endDate: "2026-12-05" }).map((r) => r.clicks), [3, 4]);
});

test("overview totals: a daily report that misses part of the period is not used", () => {
  assert.deepEqual(dailyRowsFor(daily, { startDate: "2026-11-09", endDate: "2026-12-06" }), []);
});
