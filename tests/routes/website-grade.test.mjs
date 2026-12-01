import test from "node:test";
import assert from "node:assert/strict";
import { gradeWebsite, letterGrade } from "../../src/lib/seo/grade.ts";
import { gradeSite } from "../../src/lib/seo/grade-server.ts";

const good = `<html lang="en"><head><title>Handmade wooden furniture</title><meta name="description" content="Solid wood tables and chairs made to order, with delivery across the country."><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="canonical" href="https://example.com/"><link rel="icon" href="/f.png"><meta property="og:title" content="a"><meta property="og:description" content="b"><meta property="og:image" content="c"><meta name="twitter:card" content="summary"><script type="application/ld+json">{}</script></head><body><h1>Furniture</h1><h2>Tables</h2><p>${"wood ".repeat(320)}</p><a href="/a">Tables</a><a href="/b">Chairs</a><a href="/c">Contact</a><a href="https://instagram.com/x">Instagram</a><img src="a.jpg" alt="Table" width="10" height="10"></body></html>`;
const page = (html, extra = {}) => ({ url: "https://example.com/", status: 200, html, headers: { "content-encoding": "br" }, ms: 200, ...extra });
const ids = (report) => report.issues.map((item) => item.id);

test("grade: a complete page has no problems and an A+", () => {
  const report = gradeWebsite([page(good)], { robotsTxt: true, sitemap: true });
  assert.deepEqual(ids(report), []);
  assert.equal(report.grade, "A+");
  assert.equal(report.categories.length, 5);
});
test("grade: problems are found, each with fix steps", () => {
  const report = gradeWebsite([page('<html><body><img src="a.jpg"><a href="/x"></a><!-- <h1>old</h1> --><script>document.write("<h1>x</h1>")</script></body></html>', { url: "http://example.com/", headers: {}, ms: 3000 })], { robotsTxt: false, sitemap: null });
  for (const id of ["title", "description", "h1", "alt", "viewport", "https", "link-text", "response", "compression", "og-image", "robots"]) assert.ok(ids(report).includes(id), id);
  assert.ok(!ids(report).includes("sitemap"), "an unread sitemap is not a failure");
  assert.ok(report.issues.every((item) => item.fix.length && item.failures.length));
  assert.ok(report.score < 60);
});
test("grade: duplicate titles across pages, and per-page results", () => {
  const report = gradeWebsite([page(good), page(good, { url: "https://example.com/a" })], { robotsTxt: true, sitemap: true });
  assert.deepEqual(ids(report), ["duplicate-title"]);
  assert.equal(report.pages.length, 2);
  assert.equal(report.pages[1].issues[0].id, "duplicate-title");
});
test("grade: letters", () => {
  assert.deepEqual([100, 90, 82, 60, 39].map(letterGrade), ["A+", "A", "B+", "C", "F"]);
});
test("grade: follows sub-pages, obeys robots.txt, reports broken pages and stops at the limit", async () => {
  const asked = [];
  const files = { "/robots.txt": ["text/plain", "User-agent: *\nDisallow: /private"], "/": ["text/html", '<a href="/a">A</a><a href="/private">P</a><a href="/gone">G</a><a href="https://other.test/">O</a><a href="/photo.jpg">J</a>'], "/a": ["text/html", '<a href="/b">B</a>'], "/b": ["text/html", "b"] };
  const get = async (url) => {
    const { pathname } = new URL(url); asked.push(url);
    const file = files[pathname];
    return { response: new Response(null, { status: file ? 200 : 404, headers: { "content-type": file?.[0] ?? "text/html" } }), finalUrl: url, body: file?.[1] ?? "" };
  };
  const report = await gradeSite("https://example.com/", 3, get);
  assert.deepEqual(report.pages.map((item) => new URL(item.url).pathname), ["/", "/a", "/b"]);
  assert.deepEqual(report.broken.map((item) => item.status), [404]);
  assert.equal(report.blockedByRobots, 1);
  assert.ok(!asked.some((url) => /private|other\.test|photo/.test(url)));
});
test("grade: links to the site's own subdomains count as internal", () => {
  const html = good.replace(/<a href="\/[abc]">[^<]*<\/a>/g, "").replace("<img", '<a href="https://en.example.com/">1</a><a href="https://fr.example.com/">2</a><a href="https://de.example.com/">3</a><img');
  assert.ok(!ids(gradeWebsite([page(html)], { robotsTxt: true, sitemap: true })).includes("internal-links"));
});
