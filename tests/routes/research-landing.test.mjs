import test from "node:test";
import assert from "node:assert/strict";
import { researchLanding } from "../../src/lib/seo/research-landing.ts";

const sites = [{ domain: "a.com" }, { domain: "b.com" }];
test("research: opens the website with the newest report, or the only website", () => {
  assert.equal(researchLanding(sites, "b.com"), "/dashboard/research/b.com");
  assert.equal(researchLanding([{ domain: "a.com" }], null), "/dashboard/research/a.com");
});
test("research: asks when there is a real choice, and never opens a website the user cannot see", () => {
  assert.equal(researchLanding(sites, null), null);
  assert.equal(researchLanding(sites, "other.com"), null);
  assert.equal(researchLanding([], "a.com"), null);
});
