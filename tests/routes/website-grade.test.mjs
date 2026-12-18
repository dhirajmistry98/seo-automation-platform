import test from "node:test";
import assert from "node:assert/strict";
import { gradeWebsite, letterGrade, socialNetwork } from "../../src/lib/seo/grade.ts";
import { gradeSite } from "../../src/lib/seo/grade-server.ts";

const good = `<html lang="en"><head><title>Handmade wooden furniture</title><meta name="description" content="Solid wood tables and chairs made to order, with delivery across the country."><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="canonical" href="https://example.com/"><link rel="icon" href="/f.png"><meta property="og:title" content="a"><meta property="og:description" content="b"><meta property="og:image" content="c"><meta name="twitter:card" content="summary"><meta name="author" content="Team"><script type="application/ld+json">{"@type":"Organization"}</script></head><body><h1>Furniture</h1><h2>Tables</h2><h2>Do you deliver?</h2><p>${"wood ".repeat(320)}</p><a href="/a">Tables</a><a href="/b">Chairs</a><a href="/c">Contact</a><a href="https://instagram.com/x">Instagram</a><img src="a.jpg" alt="Table" width="10" height="10"></body></html>`;
const page = (html, extra = {}) => ({ url: "https://example.com/", status: 200, html, headers: { "content-encoding": "br" }, ms: 200, ...extra });
const ids = (report) => report.issues.map((item) => item.id);

test("grade: a complete page has no problems and an A+", () => {
  const report = gradeWebsite([page(good)], { robotsTxt: true, sitemap: true, llmsTxt: true, aiBlocked: [] });
  assert.deepEqual(ids(report), []);
  assert.equal(report.grade, "A+");
  assert.equal(report.categories.length, 6);
  assert.equal(report.inspection.title, "Handmade wooden furniture");
  assert.equal(report.inspection.headings[0].values[0], "Furniture");
  assert.equal(report.inspection.images.missingAlt, 0);
  assert.equal(report.inspection.keywords[0].keyword, "wood");
  assert.equal(report.inspection.keywords[0].frequency, 320);
  assert.equal(report.inspection.robotsTxt, true);
});
test("grade: problems are found, each with fix steps", () => {
  const report = gradeWebsite([page('<html><body><img src="a.jpg"><a href="/x"></a><!-- <h1>old</h1> --><script>document.write("<h1>x</h1>")</script></body></html>', { url: "http://example.com/", headers: {}, ms: 3000 })], { robotsTxt: false, sitemap: null, llmsTxt: false, aiBlocked: ["GPTBot"] });
  for (const id of ["title", "description", "h1", "alt", "viewport", "https", "link-text", "response", "compression", "og-image", "robots"]) assert.ok(ids(report).includes(id), id);
  assert.ok(!ids(report).includes("sitemap"), "an unread sitemap is not a failure");
  assert.ok(report.issues.every((item) => item.fix.length && item.failures.length && item.why));
  assert.ok(report.score < 60);
});
test("grade: duplicate titles across pages, and per-page results", () => {
  const report = gradeWebsite([page(good), page(good, { url: "https://example.com/a" })], { robotsTxt: true, sitemap: true, llmsTxt: true, aiBlocked: [] });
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
  assert.ok(!ids(gradeWebsite([page(html)], { robotsTxt: true, sitemap: true, llmsTxt: true, aiBlocked: [] })).includes("internal-links"));
});
test("grade: GEO problems and ready-to-paste fixes made from the page", () => {
  const html = '<html><head><title>Hi</title></head><body><h1>Teak dining tables</h1><p>' + 'Solid teak tables built to last for many years in your home. '.repeat(12) + '</p><img src="/img/teak-table-2400x1600.jpg"></body></html>';
  const report = gradeWebsite([page(html)], { robotsTxt: true, sitemap: true, llmsTxt: false, aiBlocked: ["GPTBot", "ClaudeBot"] });
  const fix = (id) => report.issues.find((item) => item.id === id)?.failures[0].suggestion;
  for (const id of ["geo-schema", "geo-questions", "geo-author", "llms", "ai-bots"]) assert.ok(ids(report).includes(id), id);
  assert.match(fix("title-length"), /^<title>Teak dining tables \| Example<\/title>$/);
  assert.match(fix("description"), /^<meta name="description" content="Solid teak tables built/);
  assert.ok(fix("description").length < 200);
  assert.match(fix("alt"), /alt="Teak table"/);
  assert.match(fix("canonical"), /href="https:\/\/example\.com\/"/);
  assert.match(fix("ai-bots"), /User-agent: GPTBot\nAllow: \/\n\nUser-agent: ClaudeBot/);
  assert.match(fix("llms"), /^# Example/);
  assert.ok(report.categories.some((item) => item.name === "GEO"));
});
test("social: counts profile links per network, ignores share buttons and bare home pages", () => {
  const html = good.replace("</body>", '<a href="https://www.facebook.com/shop">F</a><a href="https://www.facebook.com/sharer/sharer.php?u=x">share</a><a href="https://twitter.com/intent/tweet?text=x">tweet</a><a href="https://x.com/">X</a><a href="https://www.linkedin.com/company/shop">L</a><a href="https://youtu.be/abc">Y</a></body>');
  const report = gradeWebsite([page(html), page(html, { url: "https://example.com/a" })], { robotsTxt: true, sitemap: true, llmsTxt: true, aiBlocked: [] });
  const by = Object.fromEntries(report.social.networks.map((item) => [item.name, item.profiles]));
  assert.equal(by.Facebook.length, 1); assert.equal(by.Facebook[0].pages, 2);
  assert.equal(by["X (Twitter)"].length, 0);
  assert.equal(by.LinkedIn.length, 1); assert.equal(by.YouTube.length, 1); assert.equal(by.Instagram.length, 1);
  assert.equal(report.social.count, 4);
  assert.deepEqual(report.social.shareTags.map((item) => item.found), [true, true, true, true]);
  assert.equal(socialNetwork(new URL("https://wa.me/919999999999")), "WhatsApp");
  assert.equal(socialNetwork(new URL("https://example.com/facebook")), null);
});
test("grade: asks for at most 100 pages, however many are requested", async () => {
  const links = Array.from({ length: 150 }, (_, i) => `<a href="/p${i}">Page ${i}</a>`).join("");
  const get = async (url) => {
    const { pathname } = new URL(url);
    const body = pathname === "/" ? links : pathname.startsWith("/p") ? "<title>x</title>" : "";
    return { response: new Response(null, { status: body ? 200 : 404, headers: { "content-type": "text/html" } }), finalUrl: url, body };
  };
  const report = await gradeSite("https://example.com/", 500, get);
  assert.equal(report.pages.length, 100);
  assert.equal(report.requested, 100);
  assert.equal(report.stoppedEarly, false);
  const early = await gradeSite("https://example.com/", 100, get, Date.now() - 1);
  assert.equal(early.pages.length, 1);
  assert.equal(early.stoppedEarly, true);
});
test("grade: footer-style checks count once for the whole website, not once per page", () => {
  const bare = good.replace(/<a href="https:\/\/instagram\.com\/x">Instagram<\/a>/, "").replace('{"@type":"Organization"}', "{}");
  const all = { robotsTxt: true, sitemap: true, llmsTxt: true, aiBlocked: [] };
  // The social link and Organization markup are on the home page only.
  const some = gradeWebsite([page(good), page(bare, { url: "https://example.com/a" }), page(bare, { url: "https://example.com/b" })], all);
  assert.ok(!ids(some).includes("profiles") && !ids(some).includes("geo-schema"));
  assert.ok(some.pages.every((item) => !item.issues.some((issue) => ["profiles", "geo-schema"].includes(issue.id))));
  // Missing everywhere: reported once, with the number of pages checked, and not repeated on each sub-page.
  const none = gradeWebsite([page(bare), page(bare, { url: "https://example.com/a" }), page(bare, { url: "https://example.com/b" })], all);
  const profiles = none.issues.find((item) => item.id === "profiles");
  assert.equal(profiles.failures.length, 1);
  assert.match(profiles.failures[0].problem, /checked 3 pages/);
  assert.ok(none.pages.every((item) => !item.issues.some((issue) => issue.id === "profiles")));
});
test("grade: one passing network or gateway error does not change which pages are graded", async () => {
  const calls = {};
  const get = async (url) => {
    const { pathname } = new URL(url); calls[pathname] = (calls[pathname] ?? 0) + 1;
    if (pathname === "/a" && calls[pathname] === 1) throw new Error("socket hang up");
    if (pathname === "/b" && calls[pathname] === 1) return { response: new Response(null, { status: 503, headers: { "content-type": "text/html" } }), finalUrl: url, body: "" };
    if (pathname === "/dead") throw new Error("ECONNRESET");
    const body = pathname === "/" ? '<a href="/a">A</a><a href="/b">B</a><a href="/dead">D</a>' : pathname === "/a" || pathname === "/b" ? "<title>x</title>" : "";
    return { response: new Response(null, { status: body ? 200 : 404, headers: { "content-type": "text/html" } }), finalUrl: url, body };
  };
  const report = await gradeSite("https://example.com/", 10, get);
  assert.deepEqual(report.pages.map((item) => new URL(item.url).pathname).sort(), ["/", "/a", "/b"]);
  assert.deepEqual(report.unreachable.map((url) => new URL(url).pathname), ["/dead"]);
  assert.equal(calls["/dead"], 2, "a failing page is tried exactly twice");
});
