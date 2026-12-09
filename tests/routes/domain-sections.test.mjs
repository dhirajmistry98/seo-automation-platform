import test from "node:test";
import assert from "node:assert/strict";
import { intentSummary, linkSummary, queryIntent } from "../../src/lib/seo/domain-sections.ts";

test("domain overview: keywords are counted by intent, with the brand as navigational", () => {
  const rows = intentSummary([{ query: "wootique", clicks: 5, impressions: 9 }, { query: "buy teak chair", clicks: 2, impressions: 20 }], ["wootique"]);
  assert.deepEqual(rows.filter((row) => row.keywords).map((row) => [row.intent, row.keywords, row.clicks, row.share]), [["navigational", 1, 5, 50], ["transactional", 1, 2, 50]]);
});

test("domain overview: lost links are left out and links are grouped by site and page", () => {
  const link = (source, nofollow, status = "live") => ({ sourceUrl: source, targetUrl: "https://a.com/", anchor: "a", nofollow, status });
  const out = linkSummary([link("https://www.one.com/x", "yes"), link("https://one.com/y", "no"), link("https://two.com/", "unknown"), link("https://gone.com/", "no", "lost")]);
  assert.deepEqual([out.total, out.follow, out.nofollow], [3, 1, 1]);
  assert.deepEqual(out.domains.map((row) => [row.name, row.links]), [["one.com", 2], ["two.com", 1]]);
  assert.deepEqual(out.pages, [{ name: "https://a.com/", links: 3, domains: 2 }]);
});

test("domain overview: plain searches are general, not guessed as informational, and a misspelt brand is the brand", () => {
  const of = (query) => queryIntent(query, ["wootique"]);
  assert.deepEqual(["wooden furniture", "custom table", "how to polish teak", "woodtique", "wootiqeu", "boutique furniture"].map(of),
    ["general", "general", "informational", "navigational", "navigational", "general"]);
});
