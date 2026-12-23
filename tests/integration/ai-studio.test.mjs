import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startDb, seedSite } from "./harness.mjs";
import { siteDefaults, summaryData } from "../../src/lib/ai/site-defaults.ts";
import { auditHtml } from "../../src/lib/seo/audit.ts";
import { persistCrawlResult } from "../../src/lib/seo/persist-crawl.ts";
import { analyzeSearchVisibility } from "../../src/lib/seo/search-visibility.ts";

let env;
before(async () => { env = await startDb(); });
after(async () => { await env.stop(); });
beforeEach(async () => {
  for (const c of await env.db.listCollections().toArray()) await env.db.collection(c.name).deleteMany({});
});
const site = () => env.db.collection("websites").findOne({ domain: "example.com" });

const RICH = `<html lang="en"><head><title>How our verified service helps local businesses</title><meta name="description" content="A clear summary that explains the service, the people responsible, and the evidence customers can review."><meta name="author" content="Example Editor"><script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": [{ "@type": "Organization", name: "Example" }, { "@type": "Article", author: { "@type": "Person", name: "Ed" }, datePublished: "2026-10-10" }, { "@type": "FAQPage", mainEntity: [] }] })}</script></head><body><h1>Our service</h1><h2>How does this service work?</h2><p>This explanation provides a concise answer with useful context and verifiable steps for readers who need to understand the service.</p><a href="https://source.test/report">Primary source</a></body></html>`;
const BARE = `<html><head><title>x</title></head><body><p>Hello</p></body></html>`;
const access = { robotsTxt: { available: true, statusCode: 200 }, bots: { GPTBot: "allowed_on_root", "OAI-SearchBot": "not_specified", ClaudeBot: "blocked_on_root", PerplexityBot: "unknown", "Google-Extended": "not_specified" }, llmsTxt: { status: "not_found", statusCode: 404, bytes: null } };

async function crawl(pages, auditId = "audit-1") {
  const s = await site();
  const audited = pages.map(([path, html]) => auditHtml(`https://example.com${path}`, `https://example.com${path}`, 200, html, new Headers()));
  await persistCrawlResult({ db: env.db, site: s, ownerId: "user-1", auditId, pages: audited, skippedByRobots: 0, failedPages: 0, searchAccess: access, startedAt: new Date() });
  return s;
}
/** The same read the visibility route does. */
async function report(s, auditId = "audit-1") {
  const audit = await env.db.collection("seo_audits").findOne({ organizationId: s.organizationId, websiteDomain: "example.com", status: "completed" }, { sort: { completedAt: -1 } });
  const pages = await env.db.collection("seo_pages").find({ organizationId: s.organizationId, websiteDomain: "example.com", auditId }).toArray();
  return analyzeSearchVisibility(pages, audit.searchAccess);
}

test("GEO/AEO/LLMO: a crawled page with real markup scores from what the crawler saved, and a bare page does not", async () => {
  await seedSite(env.db);
  const rich = await report(await crawl([["/", RICH]]));
  assert.equal(rich.pageCount, 1);
  assert.deepEqual([rich.scores.geo, rich.scores.aeo, rich.scores.llmo], [100, 100, 100]);
  assert.equal(rich.crawlerAccess.bots.ClaudeBot, "blocked_on_root");
  assert.equal(rich.crawlerAccess.llmsTxt.status, "not_found");
  assert.equal(rich.recommendations.length > 0, true, "eeat still has gaps, so it still recommends something");

  const bare = await report(await crawl([["/b", BARE]], "audit-2"), "audit-2");
  assert.ok(bare.scores.geo < 40 && bare.scores.aeo < 40, JSON.stringify(bare.scores));
  assert.ok(bare.recommendations.some((r) => /structured data/i.test(r)));
  assert.ok(bare.dimensions.aeo.signals.every((s) => s.evidence.startsWith("0 of 1 sampled pages") || s.score > 0));
});

test("GEO/AEO/LLMO: a mixed site is scored by coverage across pages", async () => {
  await seedSite(env.db);
  const mixed = await report(await crawl([["/", RICH], ["/b", BARE]]));
  assert.equal(mixed.pageCount, 2);
  const entity = mixed.dimensions.geo.signals.find((s) => s.id === "geo.entity_identity");
  assert.equal(entity.score, 50);
  assert.equal(entity.status, "partial");
});

test("AI Studio data: keywords and pages come from this website's saved crawl and Search Console data", async () => {
  const { scope } = await seedSite(env.db);
  await crawl([["/", RICH], ["/b", BARE]]);
  await env.db.collection("google_search_console_reports").insertOne({ ...scope, dimension: "query", generatedAt: new Date(), rows: [{ keys: ["wooden tables"], clicks: 1, impressions: 90, position: 8 }, { keys: ["oak chairs"], clicks: 0, impressions: 400, position: 12 }] });
  const d = await siteDefaults(env.db, await site());
  assert.deepEqual(d.keywords.slice(0, 3), ["seo audit", "oak chairs", "wooden tables"], "saved keywords first, then queries by impressions");
  assert.equal(d.pages.length, 2);
  assert.match(d.pages.find((p) => p.url.endsWith("/")).title, /verified service/);
  assert.equal(d.hasAudit, true); assert.equal(d.hasSearchConsole, true);
});

test("AI Studio data: another website's data never leaks into the defaults", async () => {
  await seedSite(env.db);
  await seedSite(env.db, { userId: "user-2", domain: "other.com" });
  const o = await env.db.collection("websites").findOne({ domain: "other.com" });
  await env.db.collection("seo_pages").insertOne({ organizationId: o.organizationId, websiteDomain: "other.com", url: "https://other.com/secret", title: "Secret", status: 200, crawledAt: new Date() });
  const d = await siteDefaults(env.db, await site());
  assert.equal(d.pages.some((p) => p.url.includes("other.com")), false);
});

test("AI Studio data: audit summary uses the real audit; with nothing saved there is nothing to summarise", async () => {
  await seedSite(env.db);
  assert.equal(await summaryData(env.db, await site()), null);
  const s = await crawl([["/", BARE]]);
  await env.db.collection("seo_issues").insertMany([
    { organizationId: s.organizationId, websiteDomain: "example.com", title: "Seeded custom issue", severity: "high", status: "open", pageUrl: "https://example.com/" },
    { organizationId: s.organizationId, websiteDomain: "example.com", title: "Seeded custom issue", severity: "high", status: "open", pageUrl: "https://example.com/b" },
    { organizationId: s.organizationId, websiteDomain: "example.com", title: "Old fixed issue", severity: "critical", status: "resolved", pageUrl: "https://example.com/c" },
  ]);
  const data = await summaryData(env.db, await site());
  assert.equal(data.audit.pagesCrawled, 1);
  assert.equal(typeof data.audit.score, "number");
  const row = data.audit.topOpenIssues.find((i) => i.title === "Seeded custom issue");
  assert.equal(row.pages, 2);
  assert.equal(data.audit.topOpenIssues.some((i) => i.title === "Old fixed issue"), false, "resolved issues are not reported as open");
  assert.equal(data.searchConsole, null, "no Search Console report is invented");
});
