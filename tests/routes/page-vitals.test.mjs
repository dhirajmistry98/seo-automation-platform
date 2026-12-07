import test from "node:test";
import assert from "node:assert/strict";
import { parsePageRecord, rate, vitalsSummary } from "../../src/lib/integrations/crux-pages.ts";

test("page vitals: Google's thresholds decide each rating", () => {
  assert.deepEqual([rate("largest_contentful_paint", 2500), rate("largest_contentful_paint", 2501), rate("largest_contentful_paint", 4001)], ["good", "needs improvement", "poor"]);
  assert.equal(rate("cumulative_layout_shift", "0.1" * 1), "good");
});

test("page vitals: a page passes only when every vital with data is good; no record means no data", () => {
  const record = (lcp, inp, cls) => ({ record: { metrics: { largest_contentful_paint: { percentiles: { p75: lcp } }, interaction_to_next_paint: { percentiles: { p75: inp } }, cumulative_layout_shift: { percentiles: { p75: cls } } } } });
  const pass = parsePageRecord("https://a.com/", record(1800, 150, "0.05"));
  const fail = parsePageRecord("https://a.com/b", record(5000, 150, "0.05"));
  const none = parsePageRecord("https://a.com/c", null);
  assert.equal(pass.passes, true);
  assert.equal(pass.vitals.cumulative_layout_shift.p75, 0.05);
  assert.equal(fail.passes, false);
  assert.deepEqual([none.passes, none.level], [null, "none"]);
  assert.deepEqual(vitalsSummary([pass, fail, none]), { passing: 1, failing: 1, noData: 1 });
});
