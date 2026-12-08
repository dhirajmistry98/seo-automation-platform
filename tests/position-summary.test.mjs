import test from "node:test";
import assert from "node:assert/strict";
import { positionSummary } from "../src/lib/seo/position-summary.ts";

test("position card: counts keywords entering and leaving the top 10 and lists the most seen first", () => {
  const row = (keyword, position, previous, impressions) => ({ keyword, position, previous, impressions });
  const out = positionSummary({ totals: { visibility: 21.7 }, previousTotals: { visibility: 6.6 }, tracked: [row("jhula", 11, 5, 40), row("live edge dining table", 1, 5, 900), row("custom beds", 8, null, 70), row("table top", null, 59, 0)] });
  assert.deepEqual([out.change, out.topTen, out.entered, out.lost, out.tracked], [15.1, 2, 1, 1, 4]);
  assert.deepEqual(out.keywords.map((k) => k.keyword), ["live edge dining table", "custom beds", "jhula", "table top"]);
});

test("position card: no saved report means no card data", () => {
  assert.equal(positionSummary(undefined), null);
});
