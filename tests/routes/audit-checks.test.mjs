import test from "node:test";
import assert from "node:assert/strict";
import { auditHtml } from "../../src/lib/seo/audit.ts";
import { addSiteChecks } from "../../src/lib/seo/audit-checks/site.ts";
import { addExternalLinkChecks, isBroken } from "../../src/lib/seo/audit-checks/external-links.ts";
import { cleanExcludedChecks } from "../../src/lib/seo/audit-checks/excluded.ts";

const good = (body = "<h1>Oak tables</h1><h2>Sizes</h2><p>Hand made.</p>") => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Oak dining tables made by hand</title><meta name="description" content="Solid oak dining tables made by hand in India, built to order in six sizes with free delivery."><link rel="icon" href="/favicon.ico"></head><body>${body}</body></html>`;
const ids = (page) => page.issues.map((item) => item.ruleId);
const page = (url, html, extra = {}) => Object.assign(auditHtml(url, url, 200, html, new Headers({ "content-encoding": "br", "strict-transport-security": "max-age=1" })), { redirectChain: [] }, extra);

test("page checks: a clean page raises none of the new errors or warnings", () => {
  const found = page("https://a.com/", good()).issues.filter((item) => item.severity !== "notice").map((item) => item.ruleId);
  assert.deepEqual(found, []);
});

test("page checks: doctype, double title, meta refresh, filler text and javascript links", () => {
  const html = '<html lang="en"><head><title>One title for the page</title><title>Two</title><meta http-equiv="refresh" content="0;url=/x"></head><body><h1>Hi</h1><p>Lorem ipsum dolor</p><a href="javascript:void(0)">Go</a><img src="a.jpg" alt="A"><center>x</center></body></html>';
  const found = ids(page("https://a.com/", html));
  for (const id of ["technical.doctype_missing", "metadata.title_multiple", "technical.meta_refresh", "content.placeholder_text", "internal.javascript_link", "images.dimensions_missing", "technical.deprecated_html", "metadata.favicon_missing", "schema.missing"]) assert.ok(found.includes(id), id);
});

test("page checks: an SVG title in the body is not a second title", () => {
  assert.ok(!ids(page("https://a.com/", good('<h1>A</h1><svg><title>icon</title></svg>'))).includes("metadata.title_multiple"));
});

test("site checks: duplicate text, redirect chain, canonical to broken page and sitemap gaps", () => {
  const words = "<p>" + "solid oak wood table ".repeat(20) + "</p>";
  const a = page("https://a.com/a", good(words));
  const b = page("https://a.com/b", good(words));
  const c = page("https://a.com/c", good("<h1>C</h1>"), { redirectChain: [{ url: "https://a.com/old", status: 301 }, { url: "https://a.com/older", status: 302 }] });
  const gone = Object.assign(auditHtml("https://a.com/gone", "https://a.com/gone", 404, "", new Headers()), { redirectChain: [] });
  const d = page("https://a.com/d", good("<h1>D</h1>"), { canonical: "https://a.com/gone" });
  addSiteChecks([a, b, c, gone, d], { robotsFound: true, sitemapFound: true, sitemapUrls: ["https://a.com/a", "https://a.com/gone", "https://a.com/c"] });
  assert.ok(ids(a).includes("content.duplicate") && ids(b).includes("content.duplicate"));
  assert.ok(ids(c).includes("technical.redirect_chain") && ids(c).includes("technical.redirect_temporary"));
  assert.ok(ids(c).includes("technical.sitemap_bad_url"));
  assert.ok(ids(gone).includes("technical.sitemap_bad_url"));
  assert.ok(ids(d).includes("technical.canonical_broken"));
  assert.ok(ids(b).includes("technical.sitemap_page_missing"));
  assert.ok(!ids(a).includes("technical.sitemap_page_missing"));
});

test("site checks: missing robots.txt and sitemap are reported once, on the first page", () => {
  const a = page("https://a.com/", good());
  const b = page("https://a.com/b", good("<h1>B</h1>"));
  addSiteChecks([a, b], { robotsFound: false, sitemapFound: false, sitemapUrls: [] });
  assert.ok(ids(a).includes("technical.robots_missing") && ids(a).includes("technical.sitemap_not_found"));
  assert.ok(!ids(b).includes("technical.sitemap_not_found") && !ids(b).includes("technical.sitemap_page_missing"));
});

test("external links: only clear failures count, and each link is fetched once", async () => {
  assert.deepEqual([404, 410, 500, 403, 429, 999, null, 200].map(isBroken), [true, true, true, false, false, false, false, false]);
  const a = page("https://a.com/", good('<h1>A</h1><a href="https://x.com/dead">x</a><a href="https://y.com/">y</a>'));
  const b = page("https://a.com/b", good('<h1>B</h1><a href="https://x.com/dead">x</a>'));
  const calls = [];
  await addExternalLinkChecks([a, b], async (url) => { calls.push(url); return { status: url.includes("dead") ? 404 : 403 }; });
  assert.equal(calls.length, 2);
  assert.ok(ids(a).includes("external.broken_link") && ids(b).includes("external.broken_link"));
  assert.match(a.issues.find((item) => item.ruleId === "external.broken_link").evidence, /x\.com\/dead \(HTTP 404\)/);
});

test("excluded checks: only well-formed ids are kept, sorted and without repeats", () => {
  assert.deepEqual(cleanExcludedChecks(["technical.hsts_missing", "bad id", 4, "technical.hsts_missing", "a.b"]), ["technical.hsts_missing"]);
  assert.deepEqual(cleanExcludedChecks("x"), []);
});
