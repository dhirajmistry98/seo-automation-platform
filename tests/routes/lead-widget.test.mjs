import test from "node:test";
import assert from "node:assert/strict";
import { setup, req } from "../support/harness.mjs";
import { csvCell, isWidgetId, leadsCsv, newWidgetId, parseLead, parseSettings, visitorReport } from "../../src/lib/lead-widget.ts";

const { POST: widget } = await import("../../src/app/api/public/widget/[id]/route.ts");
const { POST: manage } = await import("../../src/app/api/lead-widget/route.ts");
const ID = "A".repeat(22);
const post = (id, body, options = {}) => widget(req(`/api/public/widget/${id}`, { body, ...options }), { params: Promise.resolve({ id }) });
const lead = { name: "Asha", email: "asha@example.com", website: "example.com", consent: true };
const json = (response) => response.json();

test("widget: ids are unguessable and validated", () => {
  assert.ok(isWidgetId(newWidgetId()));
  assert.notEqual(newWidgetId(), newWidgetId());
  for (const bad of ["", "short", "A".repeat(23), "A".repeat(21) + "/", null]) assert.equal(isWidgetId(bad), false);
});
test("widget: settings reject unsafe button addresses and bad colours", () => {
  const ok = parseSettings({ brandName: " Acme ", color: "#FF6A00", ctaUrl: "https://acme.test/contact" });
  assert.deepEqual([ok.ok, ok.value?.brandName, ok.value?.color], [true, "Acme", "#ff6a00"]);
  assert.equal(parseSettings({ brandName: "A", color: "red" }).ok, false);
  assert.equal(parseSettings({ brandName: "", color: "#000000" }).ok, false);
  for (const ctaUrl of ["javascript:alert(1)", "data:text/html,x", "http://acme.test", "https://u:p@acme.test"]) assert.equal(parseSettings({ brandName: "A", color: "#000000", ctaUrl }).ok, false, ctaUrl);
  assert.equal(parseSettings({ brandName: "A", color: "#000000", ctaUrl: "mailto:hi@acme.test" }).ok, true);
});
test("widget: a lead needs a name, a valid email and consent", () => {
  assert.equal(parseLead(lead).ok, true);
  assert.equal(parseLead({ ...lead, consent: false }).ok, false);
  assert.equal(parseLead({ ...lead, consent: "on" }).ok, false);
  for (const email of ["x", "a@b", "a b@c.de", "<a>@c.de"]) assert.equal(parseLead({ ...lead, email }).ok, false, email);
  assert.equal(parseLead({ ...lead, name: "  " }).ok, false);
});
test("widget: CSV neutralises spreadsheet formulas and quotes", () => {
  assert.equal(csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
  assert.equal(csvCell("+1"), "'+1"); assert.equal(csvCell("@a"), "'@a");
  assert.equal(csvCell("a,b"), '"a,b"'); assert.equal(csvCell(5), "5");
  assert.equal(leadsCsv([{ createdAt: "2026-12-01T00:00:00Z", name: "=x", email: "a@b.co", website: "w.com", grade: "A", score: 90 }]).split("\r\n")[1], "2026-12-01T00:00:00.000Z,'=x,a@b.co,w.com,A,90");
});
test("widget: visitors see grades and fixes, never page code", () => {
  const report = visitorReport({ domain: "x.com", score: 70, grade: "B-", pages: [1, 2], categories: [{ name: "Links", score: 70, grade: "B-", extra: 1 }], social: { count: 2 }, issues: Array.from({ length: 9 }, (_, i) => ({ name: `i${i}`, impact: "high", why: "w", fix: ["1", "2", "3", "4"], failures: [{ url: "u", problem: "p", suggestion: "<secret>" }] })) });
  assert.equal(report.issues.length, 6);
  assert.equal(report.issues[0].fix.length, 3);
  assert.equal(JSON.stringify(report).includes("secret"), false);
  assert.deepEqual(Object.keys(report.categories[0]), ["name", "score", "grade"]);
});
test("widget route: refuses cross-site requests, unknown ids, bots and missing consent before any audit", async () => {
  const t = setup();
  assert.equal((await post(ID, lead, { origin: "https://evil.test" })).status, 403);
  assert.equal((await post("bad", lead)).status, 404);
  t.collections.lead_widgets = [];
  assert.equal((await post(ID, lead)).status, 404, "unknown widget");
  t.collections.lead_widgets = [{ widgetId: ID, userId: "owner-1" }];
  assert.equal((await post(ID, { ...lead, consent: false })).status, 400);
  assert.equal((await post(ID, { ...lead, email: "nope" })).status, 400);
  assert.equal((await post(ID, { ...lead, website: "not a site" })).status, 400);
  const bot = await post(ID, { ...lead, company: "Spam Inc" });
  assert.equal(bot.status, 502); assert.equal(t.inserts.length, 0, "bots save nothing");
  assert.equal(t.rateCalls.length, 0, "rejected before using any allowance");
  t.rate = { allowed: false, retryAfterSeconds: 600 };
  const limited = await post(ID, lead);
  assert.equal(limited.status, 429); assert.equal(limited.headers.get("retry-after"), "600");
  assert.ok(t.rateCalls.some((call) => call.scope === "widget-one" && call.identity === ID));
  assert.equal(t.inserts.length, 0);
});
test("widget manager: needs sign-in, validates settings and scopes the widget to the user", async () => {
  const t = setup({ loggedIn: false });
  const call = (body, options) => manage(req("/api/lead-widget", { body, ...options }));
  assert.equal((await call({ action: "save" })).status, 401);
  t.session = { user: { id: "user-1" } };
  assert.equal((await call({ action: "save", brandName: "A", color: "#000000" }, { origin: "https://evil.test" })).status, 403);
  assert.equal((await call({ action: "save", brandName: "", color: "#000000" })).status, 400);
  assert.equal((await call({ action: "nope" })).status, 400);
  assert.equal((await call({ action: "delete-lead", leadId: "not-an-id" })).status, 400);
  const saved = await call({ action: "save", brandName: "Acme", color: "#112233", ctaUrl: "https://acme.test" });
  const body = await json(saved);
  assert.equal(saved.status, 200); assert.ok(isWidgetId(body.widgetId));
  const update = t.updates.find((item) => item.name === "lead_widgets");
  assert.deepEqual(update.filter, { userId: "user-1" });
  const removed = await call({ action: "delete-lead", leadId: "6571a1c2f1d2a3b4c5d6e7f8" });
  assert.equal(removed.status, 200);
  assert.deepEqual(t.deletes.find((item) => item.name === "widget_leads").filter.userId, "user-1");
});
