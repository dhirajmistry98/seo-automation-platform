import test from "node:test";
import assert from "node:assert/strict";
import { AREA_IDS, areaPage, fullReview, trim } from "../../src/lib/mcp/review.ts";

const matches = (doc, filter) => Object.entries(filter).every(([key, want]) => (want && typeof want === "object" && "$in" in want ? want.$in.includes(doc[key] ?? null) : doc[key] === want));
const pick = (doc, projection) => {
  const fields = Object.entries(projection ?? {}).filter(([field]) => field !== "_id");
  const including = fields.some(([, on]) => on);
  return Object.fromEntries(Object.entries(doc).filter(([key]) => (including ? fields.some(([field]) => field.split(".")[0] === key) : !fields.some(([field]) => field === key))));
};
function fakeDb(data, { broken = [], filters = [] } = {}) {
  return { filters, collection: (name) => ({
    countDocuments: async (filter) => { if (broken.includes(name)) throw new Error("down"); filters.push({ name, filter }); return (data[name] ?? []).filter((doc) => matches(doc, filter)).length; },
    find: (filter, options) => {
      filters.push({ name, filter });
      let rows = (data[name] ?? []).filter((doc) => matches(doc, filter)).map((doc) => (options?.projection ? pick(doc, options.projection) : doc));
      const cursor = { sort: () => cursor, skip: (n) => { rows = rows.slice(n); return cursor; }, limit: (n) => { rows = rows.slice(0, n); return cursor; }, toArray: async () => { if (broken.includes(name)) throw new Error("down"); return rows; } };
      return cursor;
    },
  }) };
}
const site = { domain: "mine.com", organizationId: "org-1", name: "Mine", competitorDomains: ["rival.com"], ownerId: "secret-owner" };
const own = { organizationId: "org-1", websiteDomain: "mine.com" };
const issues = [
  ...Array.from({ length: 120 }, (_, i) => ({ ...own, status: "open", title: `Issue ${i}`, ownerId: "secret-owner", assigneeEmail: "private@x.test" })),
  { organizationId: "org-2", websiteDomain: "mine.com", status: "open", title: "OTHER ORG" },
  { organizationId: "org-1", websiteDomain: "other.com", status: "open", title: "OTHER SITE" },
  { ...own, status: "resolved", title: "FIXED" },
];

test("review: says what is available, missing and unreadable, never confusing the last two", async () => {
  const db = fakeDb({ seo_issues: issues }, { broken: ["pagespeed_results"] });
  const review = await fullReview(db, site);
  assert.deepEqual(review.available, ["issues"]);
  assert.deepEqual(review.couldNotRead, ["pagespeed"]);
  assert.equal(review.available.length + review.missing.length + review.couldNotRead.length, AREA_IDS.length);
  assert.ok(review.areas.filter((area) => area.status === "missing").every((area) => area.howToGet));
  const found = review.areas.find((area) => area.area === "issues");
  assert.deepEqual([found.total, found.shownHere, found.more], [120, 8, true]);
  assert.deepEqual(review.website.competitorDomains, ["rival.com"]);
});
test("review: every query is limited to this organization and website, and private fields stay out", async () => {
  const db = fakeDb({ seo_issues: issues });
  const text = JSON.stringify([await fullReview(db, site), await areaPage(db, site, "issues", 1)]);
  assert.ok(db.filters.length > 20);
  for (const { name, filter } of db.filters) assert.deepEqual([filter.organizationId, filter.websiteDomain], ["org-1", "mine.com"], name);
  for (const secret of ["OTHER ORG", "OTHER SITE", "FIXED", "secret-owner", "private@x.test"]) assert.ok(!text.includes(secret), secret);
  assert.ok(!db.filters.some(({ name }) => /lead|token|connection|user/.test(name)));
});
test("review: paging reaches every row", async () => {
  const db = fakeDb({ seo_issues: issues });
  const pages = [];
  for (let page = 1; ; page += 1) { const result = await areaPage(db, site, "issues", page); pages.push(result); if (!result.hasMore) break; }
  assert.deepEqual(pages.map((page) => page.rows.length), [50, 50, 20]);
  assert.equal(new Set(pages.flatMap((page) => page.rows.map((row) => row.title))).size, 120);
  await assert.rejects(areaPage(db, site, "widget_leads", 1), /Unknown area/);
});
test("review: very long values are shortened", () => {
  assert.equal(trim("x".repeat(900)).length, 601);
  assert.equal(trim(Array(190).fill(1)).length, 100);
});
test("review: every row of uploaded reports can be paged, and ownership fields are removed", async () => {
  const report = (n, name) => ({ ...own, kind: "import_keywords", provider: name, result: Array.from({ length: n }, (_, i) => ({ keyword: `${name}-${i}` })) });
  const db = fakeDb({ seo_research_reports: [report(70, "a"), report(45, "b")], seo_backlinks: [{ ...own, sourceUrl: "https://x.test/p", ownerId: "secret-owner", userId: "secret-user" }] });
  const seen = [];
  for (let page = 1; ; page += 1) { const result = await areaPage(db, site, "research_imports", page); seen.push(...result.rows.map((row) => row.row.keyword)); if (!result.hasMore) break; }
  assert.equal(new Set(seen).size, 115);
  const [link] = (await areaPage(db, site, "backlinks", 1)).rows;
  assert.deepEqual(Object.keys(link), ["sourceUrl"]);
});
