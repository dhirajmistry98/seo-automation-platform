import test from "node:test";
import assert from "node:assert/strict";
import { analyticsTrend, searchTrend, reportDates } from "../../src/lib/seo/google-trends.ts";
import { COUNTRIES } from "../../src/lib/seo/countries.ts";
import { buildIdeas } from "../../src/lib/seo/ideas.ts";
import { getPageHealthScore } from "../../src/lib/seo/audit.ts";

const ga = (...rows) => ({ rows: rows.map(([dimensions, metrics]) => ({ dimensionValues: dimensions.map((value) => ({ value })), metricValues: metrics.map((value) => ({ value: String(value) })) })) });
const find = (trend, key) => trend.metrics.find((item) => item.key === key);

test("trends: dates cover the range, across a month end", () => {
  assert.deepEqual(reportDates("2026-10-30", "2026-11-02"), ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
});
test("trends: analytics totals, changes and channels", () => {
  const trend = analyticsTrend({ current: ga([[], [100, 200, 120, 3000, 0.6]]), previous: ga([[], [50, 100, 80, 2000, 0.8]]), daily: ga([["20261101", "Direct"], [10, 20, 5, 100]], [["20261102", "Organic Search"], [40, 50, 40, 400]]), startDate: "2026-11-01", endDate: "2026-11-02" });
  assert.equal(find(trend, "users").value, 100);
  assert.equal(find(trend, "users").change, 100);
  assert.equal(find(trend, "time").value, 30);
  assert.equal(find(trend, "rate").value, 60);
  assert.deepEqual(trend.series.map((item) => item.name), ["Organic Search", "Direct"]);
  assert.deepEqual(trend.series[1].values.users, [10, 0]);
  assert.deepEqual(trend.series[1].values.rate, [25, null]);
});
test("trends: no data is empty, never zero", () => {
  const trend = analyticsTrend({ current: {}, previous: {}, daily: {}, startDate: "2026-11-01", endDate: "2026-11-02" });
  assert.ok(trend.metrics.every((item) => item.value === null && item.change === null));
  assert.deepEqual(trend.series, []);
  const search = searchTrend({ current: [], previous: [], daily: [], startDate: "2026-11-01", endDate: "2026-11-02" });
  assert.ok(search.metrics.every((item) => item.value === null));
});
test("trends: search console keeps unreported days empty", () => {
  const row = { clicks: 5, impressions: 100, ctr: 0.05, position: 8 };
  const trend = searchTrend({ current: [row], previous: [{ ...row, position: 10 }], daily: [{ ...row, keys: ["2026-11-02"] }], startDate: "2026-11-01", endDate: "2026-11-02" });
  assert.equal(find(trend, "ctr").value, 5);
  assert.equal(find(trend, "position").change, -20);
  assert.equal(find(trend, "position").lowerIsBetter, true);
  assert.deepEqual(trend.series[0].values.clicks, [null, 5]);
});
test("countries: every country has unique two and three letter codes", () => {
  assert.ok(COUNTRIES.length >= 200);
  assert.deepEqual(COUNTRIES.filter((item) => !/^[A-Z]{3}$/.test(item.alpha3)).map((item) => item.countryCode), []);
  assert.equal(new Set(COUNTRIES.map((item) => item.alpha3)).size, COUNTRIES.length);
  assert.equal(COUNTRIES.find((item) => item.countryCode === "IN").alpha3, "IND");
});
test("ideas: one idea per rule and page, grouped by category", () => {
  const issue = { title: "Missing title", severity: "critical", ruleId: "metadata.title_missing", pageUrl: "/a" };
  const ideas = buildIdeas([issue, issue, { ...issue, pageUrl: "/b" }, { title: "Noindex", severity: "critical", ruleId: "technical.noindex", pageUrl: "/a" }]);
  assert.equal(ideas.total, 3);
  assert.equal(ideas.pages, 2);
  assert.deepEqual(ideas.categories.map((item) => [item.name, item.count]), [["Indexing", 1], ["Titles and descriptions", 2]]);
});
test("health: every kind of audit finding lowers the score", () => {
  for (const ruleId of ["technical.mixed_content", "technical.url_long", "technical.nofollow", "hreflang.url_invalid"]) {
    assert.ok(getPageHealthScore({ issues: [{ ruleId, severity: "warning" }] }).score < 100, ruleId);
  }
});
test("countries: names that differ between servers and browsers are fixed", () => {
  const name = (code) => COUNTRIES.find((item) => item.countryCode === code).name;
  assert.deepEqual([name("HK"), name("MO"), name("PS")], ["Hong Kong", "Macao", "Palestine"]);
});
