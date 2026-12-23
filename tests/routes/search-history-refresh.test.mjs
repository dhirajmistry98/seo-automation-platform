import test from "node:test";
import assert from "node:assert/strict";
import { setup, req, ctx, json } from "../support/harness.mjs";
const { POST } = await import("../../src/app/api/sites/[domain]/search-history/route.ts");
const URL_PATH = "/api/sites/example.com/search-history";

// "Refresh data" posts nothing. It used to be answered with "Invalid request." before Search Console was ever asked.
test("refresh data: a button press with no body is accepted, not rejected as an invalid request", async () => {
  setup();
  const press = new Request("http://localhost:3000" + URL_PATH, { method: "POST", headers: { origin: "http://localhost:3000" } });
  const res = await POST(press, ctx());
  const body = await json(res);
  assert.notEqual(body.error, "Invalid request.");
  assert.notEqual(res.status, 400);
});

test("refresh data: still refuses signed-out and cross-site requests", async () => {
  setup({ loggedIn: false });
  assert.equal((await POST(new Request("http://localhost:3000" + URL_PATH, { method: "POST", headers: { origin: "http://localhost:3000" } }), ctx())).status, 401);
  setup();
  assert.equal((await POST(req(URL_PATH, { origin: "https://evil.example", body: {} }), ctx())).status, 403);
});

test("refresh data: a body that is not JSON is still refused", async () => {
  setup();
  const res = await POST(req(URL_PATH, { raw: "not json" }), ctx());
  assert.equal(res.status, 400);
});
