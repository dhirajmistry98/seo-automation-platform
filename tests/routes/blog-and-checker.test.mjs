import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BLOG_POSTS, getPost } from "../../src/lib/blog/index.ts";
import { checklist } from "../../src/lib/mcp/checklist.ts";

test("blog: unique slugs, search-sized titles and descriptions, and no broken internal links", () => {
  assert.equal(new Set(BLOG_POSTS.map((post) => post.slug)).size, BLOG_POSTS.length);
  for (const slug of ["technical-seo-audit-checklist", "how-to-track-keyword-rankings", "geo-vs-aeo-vs-llmo", "keyword-research-and-rank-tracking"]) {
    const post = getPost(slug);
    assert.ok(post.metaTitle.length <= 60 && post.description.length <= 160, `${slug} ${post.description.length}`);
    assert.ok(post.related.every((item) => getPost(item)), slug);
    for (const [, linked] of JSON.stringify(post.body).matchAll(/\]\(\/blog\/([a-z0-9-]+)\)/g)) assert.ok(getPost(linked), `${slug} -> ${linked}`);
  }
  const page = readFileSync("src/app/free-seo-check/page.tsx", "utf8");
  for (const [, linked] of page.matchAll(/href="\/blog\/([a-z0-9-]+)"/g)) assert.ok(getPost(linked), linked);
});
test("checklist: shop, location and WordPress data are optional, not gaps", () => {
  const items = checklist("a.com", ["merchant", "business_profile", "wordpress", "audits"].map((area) => ({ area, label: area, status: "missing", howToGet: "x" })));
  assert.deepEqual(items.map((item) => item.status), ["optional", "optional", "optional", "missing"]);
});
test("blog: every internal link in every article leads to an article or a real page", () => {
  for (const post of BLOG_POSTS) {
    for (const [, linked] of JSON.stringify(post.body).matchAll(/\]\(\/blog\/([a-z0-9-]+)[)#]/g)) assert.ok(getPost(linked), `${post.slug} -> ${linked}`);
    assert.ok(post.related.every((item) => getPost(item)), post.slug);
  }
});
