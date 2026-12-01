import test from "node:test";
import assert from "node:assert/strict";
import { setup, req, ctx, fakeGemini, json } from "../support/harness.mjs";
import { localBusinessMarkup, localPhrases, reviewLink } from "../../src/lib/seo/local-tools.ts";
import { activeNavHref } from "../../src/lib/dashboard/nav.ts";

const { GET, POST } = await import("../../src/app/api/sites/[domain]/local-seo/tools/route.ts");
const U = "/api/sites/example.com/local-seo/tools";
const post = (body, opts) => POST(req(U, { body, ...opts }), ctx());
const nap = { name: "Example Co", address: "1 High Street, Leeds", phone: "0113 496 0000" };

test("local: review links only accept place IDs", () => {
  assert.equal(reviewLink(" ChIJN1t_tDeuEmsRUsoyG83frY4 "), "https://search.google.com/local/writereview?placeid=ChIJN1t_tDeuEmsRUsoyG83frY4");
  for (const bad of ["", "short", "ChIJN1t_tDeuEmsRUsoyG83frY4&x=1", "https://evil.example/aaaaaaaaaa"]) assert.equal(reviewLink(bad), null);
});
test("local: phrases combine services and places, without repeats or overflow", () => {
  assert.deepEqual(localPhrases("Plumber, plumber", "Leeds"), ["plumber in leeds", "plumber near me"]);
  assert.equal(localPhrases("a,b,c,d,e,f", "1,2,3,4,5").length, 12);
  assert.deepEqual(localPhrases("", "Leeds"), []);
});
test("local: markup leaves out empty or invalid details and cannot close the script tag", () => {
  const base = { type: "Nope", name: "A </script><b>", address: "", city: "", region: "", postalCode: "", country: "", phone: "", url: "", latitude: "200", longitude: "1", opens: "9", closes: "18:00", days: ["Monday"] };
  const text = localBusinessMarkup(base);
  assert.equal(text.match(/<\/script>/g).length, 1);
  assert.match(text, /"@type": "LocalBusiness"/);
  assert.doesNotMatch(text, /address|geo|openingHours|telephone/);
});
test("local: the most specific menu item is highlighted", () => {
  assert.equal(activeNavHref("/dashboard/local-seo/reviews"), "/dashboard/local-seo/reviews");
  assert.equal(activeNavHref("/dashboard/local-seo"), "/dashboard/local-seo");
});
test("local tools: need sign-in, origin and permission", async () => {
  setup({ loggedIn: false }); assert.equal((await GET(req(U, { method: "GET" }), ctx())).status, 401);
  setup(); assert.equal((await post({ action: "keywords", services: "a" }, { origin: null })).status, 403);
  setup({ perms: ["reports.read"] }); assert.equal((await post({ action: "keywords", services: "a" })).status, 404);
});
test("local tools: listing checks need verification, saved details and a public web address", async () => {
  setup({ site: { verifiedAt: null, businessNap: nap } }); assert.equal((await post({ action: "listing-check", url: "https://dir.example.org/x" })).status, 403);
  setup(); assert.equal((await post({ action: "listing-check", url: "https://dir.example.org/x" })).status, 409);
  setup({ site: { businessNap: nap } }); assert.equal((await post({ action: "listing-check", url: "ftp://dir.example.org" })).status, 400);
  const t = setup({ site: { businessNap: nap } });
  const body = await json(await post({ action: "listing-check", url: "http://127.0.0.1/admin" }));
  assert.equal(body.listing.status, "unreachable");
  assert.equal(t.updates.at(-1).filter.organizationId, "org-1");
});
test("local tools: keyword ideas and removal", async () => {
  const t = setup();
  assert.equal((await post({ action: "keywords", services: " " })).status, 400);
  assert.equal((await post({ action: "listing-remove", url: "https://dir.example.org/x" })).status, 200);
  assert.equal(t.deletes[0].filter.websiteDomain, "example.com");
});
test("local tools: review replies are validated, drafted and fail safely", async () => {
  setup(); assert.equal((await post({ action: "reply", review: "Great", rating: 9 })).status, 400);
  let calls = fakeGemini({ text: JSON.stringify({ reply: "Thank you for visiting." }) });
  try { assert.equal((await json(await post({ action: "reply", review: "Great service", rating: 5 }))).reply, "Thank you for visiting."); } finally { calls.restore(); }
  calls = fakeGemini({ status: 500 });
  try { assert.equal((await post({ action: "reply", review: "Great service", rating: 5 })).status, 502); } finally { calls.restore(); }
});
