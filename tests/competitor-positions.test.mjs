import test from "node:test";
import assert from "node:assert/strict";
import { comparableKeywordSnapshot, compareCompetitorKeywords, compareCompetitorMatrix } from "../src/lib/seo/competitor-positions.ts";
import { parseResearchImport } from "../src/lib/seo/research-import.ts";

test("competitor positions distinguish absent export rows from confirmed unranked observations", () => {
  const own = [{ keyword: "shared", position: 8 }, { keyword: "unranked", position: null }, { keyword: "ahead", position: 2 }];
  const rival = [{ keyword: "shared", position: 3 }, { keyword: "unranked", position: 5 }, { keyword: "absent", position: 4 }, { keyword: "ahead", position: 7 }, { keyword: "not ranked", position: null }];
  const rows = compareCompetitorKeywords(own, rival);
  assert.deepEqual(Object.fromEntries(rows.map((row) => [row.keyword, row.status])), {
    shared: "competitor_ahead", unranked: "unranked", absent: "not_in_export", ahead: "you_ahead",
  });
  assert.equal(rows.length, 4);
});

test("keyword comparisons require the same provider, market, device, date and report kind", () => {
  const base = { kind: "import_keywords", provider: "Semrush", countryCode: "US", device: "desktop", observedDate: "2026-12-08" };
  assert.ok(comparableKeywordSnapshot(base, { ...base, provider: "SEMRUSH" }));
  for (const mismatch of [{ countryCode: "GB" }, { device: "mobile" }, { observedDate: "2026-12-07" }, { provider: "Ahrefs" }, { kind: "import_positions" }]) {
    assert.equal(comparableKeywordSnapshot(base, { ...base, ...mismatch }), false);
  }
});

test("keyword imports retain optional intent and SERP features for real filters", () => {
  const rows = parseResearchImport("import_keywords", 'Keyword,Position,Intent,SERP Features\n"running shoes",3,Commercial,"AI Overview, Sitelinks"', "example.com");
  assert.equal(rows[0].intent, "Commercial");
  assert.equal(rows[0].serpFeatures, "AI Overview, Sitelinks");
});

test("multi competitor matrix aligns keyword ranks and preserves unknown own rankings", () => {
  const rows = compareCompetitorMatrix([{ keyword: "shared", position: 5 }, { keyword: "strong", position: 2 }], [
    { domain: "a.com", rows: [{ keyword: "shared", position: 3 }, { keyword: "gap", position: 7 }, { keyword: "strong", position: 8 }] },
    { domain: "b.com", rows: [{ keyword: "shared", position: 9 }, { keyword: "gap", position: 4 }] },
  ]);
  assert.deepEqual(Object.fromEntries(rows.map((row) => [row.keyword, row.status])), { gap: "potential_gap", shared: "weak", strong: "strong" });
  assert.deepEqual(rows.find((row) => row.keyword === "gap")?.positions, { "a.com": 7, "b.com": 4 });
  assert.equal(rows.find((row) => row.keyword === "strong")?.positions["b.com"], null);
});
