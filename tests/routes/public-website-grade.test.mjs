import test from "node:test";
import assert from "node:assert/strict";
import { req, setup } from "../support/harness.mjs";

const { POST } = await import("../../src/app/api/public/website-grade/route.ts");

test("public graded report rejects cross-origin requests before doing work", async () => {
  const state = setup({ loggedIn: false });
  const response = await POST(req("/api/public/website-grade", { origin: "https://other.example", body: { url: "example.com", pages: 5 } }));
  assert.equal(response.status, 403);
  assert.equal(state.rateCalls.length, 0);
});

test("public graded report rejects page counts above its public limit", async () => {
  const state = setup({ loggedIn: false });
  const response = await POST(req("/api/public/website-grade", { body: { url: "example.com", pages: 100 } }));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /1 and 10 pages/);
  assert.equal(state.rateCalls.length, 0);
});

test("public graded report applies the shared hourly limit without sign-in", async () => {
  const state = setup({ loggedIn: false });
  state.rate = { allowed: false, retryAfterSeconds: 120 };
  const response = await POST(req("/api/public/website-grade", { body: { url: "example.com", pages: 5 } }));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "120");
  assert.equal(state.rateCalls[0].scope, "website-grade-public-all");
});
