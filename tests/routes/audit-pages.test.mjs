import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { auditHtml, ERROR_CHECKS, WARNING_CHECKS } from "../../src/lib/seo/audit.ts";
import { rankPages, incomingLinks } from "../../src/lib/seo/audit-pages.ts";
import { rankingBands } from "../../src/lib/seo/search-insights.ts";
import { backlinkTotals, positioning } from "../../src/lib/seo/domain-report.ts";

test("audit: an error page is one critical error, not a pile of missing-tag findings", () => {
  const page = auditHtml("https://a.com/x", "https://a.com/x", 404, "Not found", new Headers());
  assert.deepEqual(page.issues.map((item) => [item.ruleId, item.severity]), [["technical.http_error", "critical"]]);
});
test("audit: invalid JSON-LD is an error; nofollow and unnamed internal links are reported", () => {
  const html = '<html lang="en"><head><title>A page about wooden furniture</title><script type="application/ld+json">{bad</script></head><body><h1>Hi</h1><a href="/a" rel="nofollow">A</a><a href="/b"></a></body></html>';
  const found = new Map(auditHtml("https://a.com/", "https://a.com/", 200, html, new Headers()).issues.map((item) => [item.ruleId, item.severity]));
  assert.equal(found.get("schema.jsonld_invalid"), "critical");
  assert.equal(found.get("internal.nofollow_link"), "warning");
  assert.equal(found.get("internal.empty_anchor"), "notice");
});
test("pages to improve: worst page first, with incoming links counted from other pages", () => {
  const ranked = rankPages([{ title: "W", severity: "warning", pageUrl: "https://a.com/1" }, { title: "E", severity: "critical", pageUrl: "https://a.com/2" }]);
  assert.deepEqual(ranked.map((row) => row.url), ["https://a.com/2", "https://a.com/1"]);
  assert.equal(incomingLinks("https://a.com/2", [{ url: "https://a.com/1", internalLinks: ["https://a.com/2/"] }, { url: "https://a.com/2", internalLinks: ["https://a.com/2"] }]), 1);
});
test("rankings: new, lost, improved and declined come from the two periods", () => {
  const row = (key, position) => ({ key, position, clicks: 0, impressions: 20 });
  const result = rankingBands([row("a", 2), row("b", 12)], [row("a", 5), row("b", 8), row("c", 1)]);
  assert.deepEqual(result.bands[0], { label: "Top 3", count: 1, previous: 1, added: 1, lost: 1 });
  assert.deepEqual([result.improved, result.declined], [1, 1]);
});
test("domain report: counts distinct live referring domains and takes each domain's latest figures", () => {
  assert.deepEqual(backlinkTotals([{ sourceUrl: "https://www.x.com/1" }, { sourceUrl: "https://x.com/2" }, { sourceUrl: "https://y.com", status: "Lost" }]), { backlinks: 2, referringDomains: 1 });
  const points = positioning([{ targetDomain: "a.com", result: [{ date: "2026-10-01", organicTraffic: 1, organicKeywords: 2 }, { date: "2026-11-01", organicTraffic: 3, organicKeywords: 4 }] }]);
  assert.deepEqual([points[0].traffic, points[0].keywords], [3, 4]);
});
test("health: the check lists match the rules the audit can raise", () => {
  const source = ["audit.ts", "crawler.ts", "audit-checks/page.ts", "audit-checks/site.ts", "audit-checks/external-links.ts"].map((file) => readFileSync(`src/lib/seo/${file}`, "utf8")).join("\n");
  const raised = (severity) => [...new Set([...source.matchAll(new RegExp(`(?:issue\\(|withCount\\([^,]+, )"([a-z0-9_.]+)", "[^"]*", "${severity}"`, "g"))].map((match) => match[1]))];
  assert.deepEqual([...raised("critical"), "metadata.title_duplicate", "metadata.description_duplicate"].sort(), [...ERROR_CHECKS].sort());
  assert.deepEqual(raised("warning").sort(), [...WARNING_CHECKS].sort());
});
test("schema: a product without offers or reviews and a nameless breadcrumb are errors", () => {
  const block = JSON.stringify({ "@graph": [{ "@type": "Product", name: "Swing" }, { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1 }] }, { "@type": "Organization", "@id": "#o" }] });
  const page = auditHtml("https://a.com/", "https://a.com/", 200, `<html><head><script type="application/ld+json">${block}</script></head><body></body></html>`, new Headers());
  assert.match(page.issues.find((item) => item.ruleId === "schema.required_missing").evidence, /^2 items/);
});
test("anchors: types and most used anchors come from live imported links only", async () => {
  const { anchorSummary, anchorKind } = await import("../../src/lib/seo/domain-report.ts");
  assert.deepEqual(["Wootique", "https://wootique.in/x", "Image: chair", "", "oak table"].map((text) => anchorKind(text, "wootique.in")), ["branded", "url", "image", "empty", "other"]);
  const summary = anchorSummary([{ anchor: "Oak table" }, { anchor: "oak  table" }, { anchor: "Wootique" }, { anchor: "gone", status: "Lost" }, {}], "wootique.in");
  assert.deepEqual([summary.total, summary.distinct, summary.anchors[0]], [4, 3, { text: "oak table", links: 2, share: 50 }]);
  assert.deepEqual(summary.kinds, { branded: 1, url: 0, image: 0, empty: 1, other: 2 });
});
