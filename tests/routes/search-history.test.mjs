import test from "node:test";
import assert from "node:assert/strict";
import { aggregate, compare, folders, syncRange, GOOGLE_HISTORY_DAYS, RESYNC_DAYS } from "../../src/lib/seo/search-history.ts";

const day = (date, clicks, impressions, position) => ({ date, clicks, impressions, position });

test("history: first sync asks for all of Google's 16 months, later syncs re-read the last few days", () => {
  const today = Date.parse("2026-12-07T10:00:00Z");
  const first = syncRange(null, today);
  assert.equal(first.endDate, "2026-12-05");
  assert.equal(first.startDate, new Date(today - GOOGLE_HISTORY_DAYS * 86_400_000).toISOString().slice(0, 10));
  assert.equal(syncRange("2026-12-04", today).startDate, "2026-11-30");
  assert.equal(RESYNC_DAYS, 4);
  // A very old last day never asks for more than Google keeps.
  assert.equal(syncRange("2020-01-01", today).startDate, first.startDate);
});

test("history: weeks start on Monday, months on the 1st; position is weighted by impressions", () => {
  const days = [day("2026-11-30", 10, 100, 2), day("2026-12-01", 0, 300, 6), day("2026-12-07", 5, 50, 1)];
  const weeks = aggregate(days, "weekly");
  assert.deepEqual(weeks.map((w) => [w.date, w.clicks, w.impressions, w.position]), [["2026-11-30", 10, 400, 5], ["2026-12-07", 5, 50, 1]]);
  assert.equal(weeks[0].ctr, 2.5);
  assert.deepEqual(aggregate(days, "monthly").map((m) => m.date), ["2026-11-01", "2026-12-01"]);
  assert.equal(aggregate(days, "daily").length, 3);
});

test("history: a period is compared with the same number of days before it", () => {
  const days = [day("2026-12-01", 4, 40, 3), day("2026-12-02", 6, 60, 3), day("2026-12-03", 10, 100, 2), day("2026-12-04", 10, 100, 2)];
  const result = compare(days, "2026-12-03", "2026-12-04");
  assert.deepEqual(result.previousRange, { from: "2026-12-01", to: "2026-12-02" });
  assert.deepEqual([result.current.clicks, result.previous.clicks, result.hasPrevious], [20, 10, true]);
  assert.equal(compare(days, "2026-12-01", "2026-12-02").hasPrevious, false);
});

test("history: pages roll up into their first folder", () => {
  const rows = [
    { key: "https://a.com/", clicks: 5, impressions: 50, position: 3, ctr: 10 },
    { key: "https://a.com/about", clicks: 1, impressions: 10, position: 2, ctr: 10 },
    { key: "https://a.com/blog/a", clicks: 3, impressions: 30, position: 4, ctr: 10 },
    { key: "https://a.com/blog/b/c", clicks: 7, impressions: 70, position: 8, ctr: 10 },
  ];
  assert.deepEqual(folders(rows).map((row) => [row.key, row.clicks, row.impressions]), [["/blog/", 10, 100], ["/", 6, 60]]);
});

test("projects: last 28 saved days against the 28 before, per site", async () => {
  const { searchRow } = await import("../../src/lib/seo/projects-summary.ts");
  const days = [];
  for (let i = 0; i < 56; i++) days.push(day(new Date(Date.parse("2026-10-01") + i * 86_400_000).toISOString().slice(0, 10), i < 28 ? 1 : 2, 10, i < 28 ? 8 : 6));
  const row = searchRow(days);
  assert.deepEqual([row.clicks, row.clicksChange, row.position, row.positionChange, row.to], [56, 100, 6, -2, "2026-11-25"]);
  assert.equal(searchRow([]), null);
});

test("alerts: a 30% weekly drop in Google clicks alerts; small sites and small dips do not", async () => {
  const { searchTrafficAlert } = await import("../../src/lib/seo/report-alerts.ts");
  const weeks = (before, after) => Array.from({ length: 14 }, (_, i) => day(new Date(Date.parse("2026-11-01") + i * 86_400_000).toISOString().slice(0, 10), i < 7 ? before : after, 100, 5));
  const alert = searchTrafficAlert(weeks(20, 10));
  assert.equal(alert.key, "traffic");
  assert.match(alert.message, /fell 50%.*70 against 140/);
  assert.equal(searchTrafficAlert(weeks(20, 16)), null);
  assert.equal(searchTrafficAlert(weeks(5, 1)), null);
  assert.equal(searchTrafficAlert([]), null);
});

test("tracking: each tracked keyword gets its top page by clicks and its keyword-list tags", async () => {
  const { withLandingPagesAndTags } = await import("../../src/lib/seo/search-insights.ts");
  const rows = withLandingPagesAndTags([{ keyword: "Oak Table" }, { keyword: "chair" }], [
    { keys: ["oak table", "https://a.com/a"], clicks: 1, impressions: 50 },
    { keys: ["oak table", "https://a.com/b"], clicks: 3, impressions: 10 },
  ], new Map([["oak table", ["priority"]]]));
  assert.deepEqual(rows.map((row) => [row.page, row.tags]), [["https://a.com/b", ["priority"]], [null, []]]);
});
