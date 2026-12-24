import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { startDb, seedSite } from "./harness.mjs";
import { runTool } from "../../src/lib/mcp/core-tools.ts";
import { approveProposal, applyProposal, getProposalDoc, rollbackProposal } from "../../src/lib/agent/proposals.ts";
import { buildScript, patchHtml, loadOverrides, ensureKey, scriptRenderer, pathKey, scriptTag } from "../../src/lib/agent/snippet.ts";
import { auditHtml } from "../../src/lib/seo/audit.ts";
import { applyModeFor, platformById } from "../../src/lib/agent/platforms.ts";

const SCOPES = ["seo:read", "seo:research", "seo:write"];
process.env.AUTH_SECRET = "t".repeat(40);
let env;
before(async () => { env = await startDb(); });
after(async () => { await env.stop(); });
beforeEach(async () => {
  for (const c of await env.db.listCollections().toArray()) await env.db.collection(c.name).deleteMany({});
  await seedSite(env.db, { wordpress: false });
});
const call = (name, args) => runTool(env.db, "user-1", SCOPES, name, args);
const site = () => env.db.collection("websites").findOne({ domain: "example.com" });
const install = async () => { const s = await site(); const key = await ensureKey(env.db, s); await env.db.collection("websites").updateOne({ _id: s._id }, { $set: { snippetInstalledAt: new Date() } }); return key; };
const change = (extra) => ({ domain: "example.com", changes: [{ method: "script", kind: "meta_title", target: { url: "https://example.com/pricing/" }, after: "Pricing | Example Co", rationale: "The audit found a missing title on this page.", ...extra }] });

test("script: a change cannot be proposed until the script is installed, and only for kinds it can apply", async () => {
  const none = await call("propose_changes", change());
  assert.equal(none.recorded, 0);
  assert.match(none.results[0].error, /not installed/);
  await install();
  const redirect = await call("propose_changes", change({ kind: "redirect", after: { source: "/a", target: "https://example.com/b", status: 301 } }));
  assert.match(redirect.results[0].error, /cannot apply this kind/);
  const other = await call("propose_changes", change({ target: { url: "https://other.com/x" } }));
  assert.match(other.results[0].error, /page on this website/);
});

test("script: propose, approve, apply and roll back; the script serves it and the audit sees it", async () => {
  await install();
  const out = await call("propose_changes", change());
  assert.equal(out.recorded, 1);
  const id = out.results[0].proposalId;
  const s = await site();
  await assert.rejects(applyProposal(env.db, s, id, "user-1"), /Approve this change/);
  await approveProposal(env.db, s, id, "user-1");
  assert.deepEqual(await applyProposal(env.db, s, id, "user-1"), { applied: true });
  assert.equal((await getProposalDoc(env.db, s, id)).status, "applied");
  const map = await loadOverrides(env.db, s);
  assert.equal(pathKey("https://example.com/pricing/"), "/pricing");
  assert.equal(map["/pricing"].title, "Pricing | Example Co");

  const render = await scriptRenderer(env.db, await site());
  const raw = "<html lang=\"en\"><head><meta charset=\"utf-8\"></head><body><h1>Pricing</h1></body></html>";
  assert.equal(auditHtml("https://example.com/pricing/", "https://example.com/pricing/", 200, raw, new Headers()).issues.some((i) => i.ruleId === "metadata.title_missing"), true, "the raw page has no title");
  const seen = render("https://example.com/pricing/", raw);
  assert.equal(auditHtml("https://example.com/pricing/", "https://example.com/pricing/", 200, seen, new Headers()).issues.some((i) => i.ruleId === "metadata.title_missing"), false, "as the script renders it, the title is there");
  assert.equal(render("https://example.com/other", raw), raw, "other pages are untouched");

  await rollbackProposal(env.db, s, id, "user-1");
  assert.equal((await getProposalDoc(env.db, s, id)).status, "rolled_back");
  assert.equal((await loadOverrides(env.db, s))["/pricing"], undefined, "rolling back removes the change");
});

test("script: a rollback restores what a later approved change replaced", async () => {
  await install();
  const s = await site();
  const apply = async (after) => { const r = await call("propose_changes", change({ after })); const id = r.results[0].proposalId; await approveProposal(env.db, s, id, "user-1"); await applyProposal(env.db, s, id, "user-1"); return id; };
  const first = await apply("First title for the page");
  const second = await apply("Second title for the page");
  assert.equal((await loadOverrides(env.db, s))["/pricing"].title, "Second title for the page");
  await rollbackProposal(env.db, s, second, "user-1");
  assert.equal((await loadOverrides(env.db, s))["/pricing"].title, "First title for the page");
  assert.ok(first);
});

test("script: description, canonical, schema and image alt text are applied and shown in the patched page", async () => {
  await install();
  const s = await site();
  const jobs = [
    { kind: "meta_description", after: "A clear description of the pricing page for visitors." },
    { kind: "canonical", after: "https://example.com/pricing" },
    { kind: "schema", after: "{\"@context\":\"https://schema.org\",\"@type\":\"Organization\",\"name\":\"Example Co\"}" },
    { kind: "alt_text", after: { src: "hero.png", alt: "Team at work" } },
  ];
  for (const job of jobs) { const r = await call("propose_changes", change(job)); assert.equal(r.recorded, 1, JSON.stringify(r)); await approveProposal(env.db, s, r.results[0].proposalId, "user-1"); await applyProposal(env.db, s, r.results[0].proposalId, "user-1"); }
  const o = (await loadOverrides(env.db, s))["/pricing"];
  const html = patchHtml("<html><head><title>Old</title><meta name=\"description\" content=\"old\"><link rel=\"canonical\" href=\"https://example.com/old\"></head><body><img src=\"/img/hero.png\"><img src=\"/img/x.png\" alt=\"keep\"></body></html>", o);
  assert.match(html, /content="A clear description of the pricing page for visitors\."/);
  assert.match(html, /<link rel="canonical" href="https:\/\/example.com\/pricing">/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /<img alt="Team at work" src="\/img\/hero.png">/);
  assert.match(html, /alt="keep"/);
  assert.doesNotMatch(html, /content="old"|\/old"/);
});

test("script: the served JavaScript applies a page's changes with DOM methods and ignores other pages", async () => {
  const map = { "/pricing": { title: "Pricing | Example Co", description: "Desc </script><b>x</b>", canonical: "https://example.com/pricing", robots: "noindex", schema: ["{\"@type\":\"Organization\"}"], alt: { "hero.png": "Team" } }, "/": { title: "Home" } };
  const js = buildScript(map);
  assert.doesNotMatch(js, /<\/script/i, "a value can never close the script");
  const run = (pathname) => {
    const created = [], attrs = {};
    const make = (tag) => { const el = { tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; } }; created.push(el); return el; };
    const img = make("img"); img.attrs.src = "/x/hero.png"; created.length = 0;
    const document = { title: "Old", images: [img], head: { appendChild(el) { attrs[el.tag + ":" + (el.attrs.name || el.attrs.rel || el.type)] = el; } }, querySelector: () => null, createElement: make, addEventListener() {} };
    vm.runInNewContext(js, { document, location: { pathname } });
    return { document, attrs, img };
  };
  const pricing = run("/pricing/");
  assert.equal(pricing.document.title, "Pricing | Example Co");
  assert.equal(pricing.attrs["meta:description"].attrs.content, "Desc </script><b>x</b>", "stored as plain text, never as HTML");
  assert.equal(pricing.attrs["link:canonical"].attrs.href, "https://example.com/pricing");
  assert.equal(pricing.attrs["meta:robots"].attrs.content, "noindex");
  assert.equal(pricing.attrs["script:application/ld+json"].text, "{\"@type\":\"Organization\"}");
  assert.equal(pricing.img.attrs.alt, "Team");
  assert.equal(run("/nothing").document.title, "Old", "pages with no change are left alone");
  assert.equal(run("/").document.title, "Home");
});

test("script: in script mode the recommendations mark what the script can apply and what needs steps", async () => {
  await install();
  await env.db.collection("seo_issues").insertMany([
    { organizationId: (await site()).organizationId, websiteDomain: "example.com", ruleId: "metadata.title_missing", title: "Missing title", severity: "critical", status: "open", pageUrl: "https://example.com/a", evidence: "No <title>", recommendation: "Add one" },
    { organizationId: (await site()).organizationId, websiteDomain: "example.com", ruleId: "technical.redirect_chain", title: "Redirect chain", severity: "warning", status: "open", pageUrl: "https://example.com/b", evidence: "2 hops", recommendation: "Fix" },
  ]);
  await env.db.collection("websites").updateOne({ domain: "example.com" }, { $set: { platform: "shopify" } });
  const out = await call("get_seo_recommendations", { domain: "example.com", detail: "brief" });
  assert.equal(out.applyMode, "script");
  assert.match(out.scriptNote, /method script/);
  assert.equal(out.recommendations.find((r) => r.ruleId === "metadata.title_missing").method, "script");
  const redirect = out.recommendations.find((r) => r.ruleId === "technical.redirect_chain");
  assert.equal(redirect.method, "guide");
  assert.match(redirect.fix, /URL redirect/i, "what the script cannot do gets the platform's own steps");
});

test("script: the connection order is WordPress, then GitHub, then the script, then the platform guide", () => {
  const shop = platformById("shopify");
  assert.equal(applyModeFor(shop, { wordpress: false, github: false, script: true }), "script");
  assert.equal(applyModeFor(shop, { wordpress: false, github: true, script: true }), "github");
  assert.equal(applyModeFor(shop, { wordpress: true, github: true, script: true }), "plugin");
  assert.equal(applyModeFor(shop, { wordpress: false, github: false, script: false }), "guide");
  assert.equal(applyModeFor(null, { wordpress: false, github: false, script: false }), "unknown");
  assert.equal(scriptTag("https://seostudio.vercel.app/", "a".repeat(32)), `<script src="https://seostudio.vercel.app/api/public/snippet/${"a".repeat(32)}" async></script>`);
});

test("script: values the model wraps in HTML or double-escapes are cleaned, so a title never goes live as markup", async () => {
  const { normalizeValue } = await import("../../src/lib/agent/proposals.ts");
  assert.equal(normalizeValue("meta_title", "<title>Example Co | Pricing</title>"), "Example Co | Pricing");
  assert.equal(normalizeValue("meta_description", "<meta name=\"description\" content=\"A clear summary.\">"), "A clear summary.");
  assert.equal(normalizeValue("canonical", "<link rel=\"canonical\" href=\"https://example.com/p\">"), "https://example.com/p");
  assert.equal(normalizeValue("schema", "<script type=\"application/ld+json\">{\"@type\":\"Organization\"}</script>"), "{\"@type\":\"Organization\"}");
  assert.equal(normalizeValue("schema", { "@type": "Organization" }), "{\"@type\":\"Organization\"}", "an object becomes JSON text");
  assert.equal(JSON.parse(normalizeValue("schema", "{\\\"@type\\\":\\\"Organization\\\"}"))["@type"], "Organization", "double-escaped quotes are repaired");
  assert.equal(normalizeValue("meta_title", "Plain title"), "Plain title");
  await install();
  const wrapped = await call("propose_changes", change({ after: "<title>Pricing | Example Co</title>" }));
  assert.equal(wrapped.recorded, 1);
  const s = await site();
  assert.equal((await getProposalDoc(env.db, s, wrapped.results[0].proposalId)).after, "Pricing | Example Co");
  const markup = await call("propose_changes", change({ after: "Hello <b>world</b>" }));
  assert.match(markup.results[0].error, /plain text/);
  const edits = await call("propose_changes", { domain: "example.com", changes: [{ method: "script", kind: "meta_title", target: { url: "https://example.com/p" }, edits: [{ find: "<head>", replace: "<title>x</title>" }], rationale: "The audit found no title here." }] });
  assert.match(edits.results[0].error, /not edits/);
  const bad = await call("propose_changes", change({ kind: "canonical", after: "not a url" }));
  assert.match(bad.results[0].error, /full URL/);
});
