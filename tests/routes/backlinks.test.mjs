import test from "node:test";
import assert from "node:assert/strict";
import { setup, req, ctx, json } from "../support/harness.mjs";
import * as b from "../../src/lib/seo/backlinks.ts";
const { GET, POST, DELETE } = await import("../../src/app/api/sites/[domain]/backlinks/route.ts");
const D = "example.com", S = "https://other.org/post";
const URL_PATH = "/api/sites/example.com/backlinks";
const page = (body, status = 200, headers = { "content-type": "text/html" }) => async (url) => ({ response: new Response(null, { status, headers }), finalUrl: url, body });

test("link list: takes the external address on each line, removes repeats and own pages", () => {
  const csv = `Source URL,Anchor,Target URL\n"https://other.org/a#x","hi","https://example.com/"\nhttps://example.com/p,https://third.net/b\nhttps://other.org/a\nhttps://blog.example.com/only\nftp://nope`;
  const out = b.parseLinkList(csv, D);
  assert.deepEqual(out.links, ["https://other.org/a", "https://third.net/b"]);
  assert.equal(out.skipped, 1);
  assert.equal(b.parseLinkList("https://a.org/1\nhttps://a.org/2", D, 1).total, 2);
});
test("finds a followed link first and reads its text", () => {
  const html = `<!-- <a href="https://example.com/hidden">x</a> --><a rel="nofollow" href="https://example.com/a">One</a><a title="x>y" href='https://www.example.com/b?x=1&amp;y=2'><span>Two &amp; more</span></a><a href="https://notexample.com">no</a>`;
  const link = b.findBacklink(S, S, html, D);
  assert.deepEqual([link.status, link.follow, link.anchor, link.targetUrl, link.linkCount], ["live", true, "Two & more", "https://www.example.com/b?x=1&y=2", 2]);
});
test("nofollow comes from the link or the whole page; image links use alt text", () => {
  const sponsored = b.findBacklink(S, S, `<a href="//example.com" rel="sponsored noopener"><img alt="Logo" src="x"></a>`, D);
  assert.deepEqual([sponsored.follow, sponsored.rel, sponsored.anchor], [false, ["sponsored"], "Image: Logo"]);
  const meta = b.findBacklink(S, S, `<meta name="robots" content="noindex, nofollow"><a href="https://example.com">x</a>`, D);
  assert.equal(meta.follow, false); assert.match(meta.note, /not to index/);
});
test("check: missing, removed, blocked and non-web pages are told apart", async () => {
  assert.equal((await b.checkBacklink(S, D, page("<a href='/own'>x</a><script>'<a href=\"https://example.com\">x</a>'</script>"))).status, "missing");
  assert.equal((await b.checkBacklink(S, D, page("", 404))).status, "missing");
  assert.equal((await b.checkBacklink(S, D, page("", 403))).status, "unreachable");
  assert.equal((await b.checkBacklink(S, D, page("x", 200, { "content-type": "application/pdf" }))).status, "unreachable");
  assert.equal((await b.checkBacklink(S, D, async () => { throw new Error("private address"); })).status, "unreachable");
});
test("summary and CSV", () => {
  const link = b.findBacklink(S, S, `<a href="https://example.com">=HYPERLINK("x")</a>`, D);
  assert.deepEqual(b.summarizeBacklinks([link]).domains, [["other.org", 1]]);
  assert.match(b.backlinksCsv([link]), /"'=HYPERLINK\(""x""\)"/);
});
test("route refuses signed-out, cross-site, unverified and permission-less requests", async () => {
  setup({ loggedIn: false });
  assert.equal((await GET(req(URL_PATH, { method: "GET" }), ctx())).status, 401);
  assert.equal((await POST(req(URL_PATH, { body: { urls: [S] } }), ctx())).status, 401);
  setup({ perms: ["audit.run"] });
  assert.equal((await POST(req(URL_PATH, { body: { urls: [S] }, origin: "https://evil.example" }), ctx())).status, 403);
  assert.equal((await DELETE(req(URL_PATH, { method: "DELETE", origin: "https://evil.example" }), ctx())).status, 403);
  setup({ perms: ["reports.read"] });
  assert.equal((await POST(req(URL_PATH, { body: { urls: [S] } }), ctx())).status, 404);
  assert.equal((await DELETE(req(URL_PATH, { method: "DELETE" }), ctx())).status, 404);
  setup({ perms: ["audit.run"], site: { verifiedAt: null } });
  assert.equal((await POST(req(URL_PATH, { body: { urls: [S] } }), ctx())).status, 403);
  setup({ perms: ["audit.run"] });
  const own = await POST(req(URL_PATH, { body: { urls: ["https://example.com/a"] } }), ctx());
  assert.equal(own.status, 400); assert.match((await json(own)).error, /another website/);
});
