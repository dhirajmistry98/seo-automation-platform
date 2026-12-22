import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { startDb, seedSite } from "./harness.mjs";
import { runTool, TOOLS } from "../../src/lib/mcp/core-tools.ts";
import { applyProposal, approveProposal, applyEdits, getProposalDoc, rejectProposal, rollbackProposal, recordVerification } from "../../src/lib/agent/proposals.ts";
import { setWordPressTransport } from "../../src/lib/agent/wordpress.ts";
import { claimJob, completeJob, getJob, getJobFile, workerAuthorized } from "../../src/lib/agent/jobs.ts";
import { evaluate, verifyLivePage } from "../../src/lib/agent/verify.ts";
import { agentCall, runApproval } from "../../src/lib/agent/runner.ts";
import { buildInstructions, siteContext } from "../../src/lib/agent/context.ts";
import { AGENT_TOOLS } from "../../src/lib/agent/tools.ts";

const SCOPES = ["seo:read", "seo:research", "seo:write"];
process.env.WORKER_SECRET = "w".repeat(40);
process.env.AUTH_SECRET = "t".repeat(40);
let env;
before(async () => { env = await startDb(); });
after(async () => { setWordPressTransport(null); await env.stop(); });
beforeEach(async () => {
  for (const c of await env.db.listCollections().toArray()) await env.db.collection(c.name).deleteMany({});
  await seedSite(env.db, { wordpress: true });
});
const call = (name, args, userId = "user-1", scopes = SCOPES) => runTool(env.db, userId, scopes, name, args);
const site = () => env.db.collection("websites").findOne({ domain: "example.com" });
const sha = (t) => createHash("sha256").update(t).digest("hex");

/** A fake WordPress plugin with the same contract as seo-studio.php. */
function fakeWordPress() {
  const state = { meta: { title: "Old title", description: "" }, content: "<h2>Hello</h2><p>Visit our shop</p>", revisions: [], redirects: {}, robots: "", sitemap: true, calls: [] };
  setWordPressTransport(async (_site, method, route, body, query) => {
    state.calls.push({ method, route, body });
    if (route === "/app/metadata") { const before = {}; for (const [k, v] of Object.entries(body.metadata)) { before[k] = state.meta[k] ?? ""; state.meta[k] = v; } return { updated: true, fields: body.metadata, before }; }
    if (route === "/app/content" && method === "GET") { assert.equal(query.postId, "7"); return { content: state.content, hash: sha(state.content) }; }
    if (route === "/app/content") { if (sha(state.content) !== body.expectedHash) throw new Error("The post changed after the preview was made."); state.revisions.push(state.content); state.content = body.content; return { updated: true, revisionId: state.revisions.length }; }
    if (route === "/app/content/restore") { state.content = state.revisions[body.revisionId - 1]; return { restored: true }; }
    if (route === "/app/redirects") { const prev = state.redirects[body.source] ?? null; if (body.remove) delete state.redirects[body.source]; else state.redirects[body.source] = body; return { previous: prev }; }
    if (route === "/app/robots") { const previous = state.robots; state.robots = body.text; return { previous }; }
    if (route === "/sitemap" && method === "GET") return { enabled: state.sitemap };
    if (route === "/sitemap") { state.sitemap = body.enabled; return { enabled: state.sitemap }; }
    throw new Error("unexpected route " + route);
  });
  return state;
}

test("tools: MCP clients and the in-app agent see the same tools, including the new workflow tools", () => {
  const names = TOOLS.map((t) => t.name);
  for (const t of AGENT_TOOLS) assert.ok(names.includes(t.name), t.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.includes("get_full_seo_review") && names.includes("propose_change"));
});

test("recommendations: grouped by rule with real evidence, affected pages and the right implementation method", async () => {
  const out = await call("get_seo_recommendations", { domain: "example.com" });
  assert.equal(out.recommendedMethod, "wordpress");
  const title = out.recommendations.find((r) => r.ruleId === "metadata.title_missing");
  assert.equal(title.affectedPages, 2);
  assert.equal(title.severity, "critical");
  assert.equal(title.suggestedChangeKind, "meta_title");
  assert.equal(title.evidence[0].detail, "No <title> found");
  assert.match(title.implementation.code, /title/i);
  assert.equal(out.recommendations[0].ruleId, "metadata.title_missing", "critical first");
  await env.db.collection("websites").updateOne({ domain: "example.com" }, { $unset: { pluginTokenEncrypted: "" } });
  assert.equal((await call("get_seo_recommendations", { domain: "example.com" })).recommendedMethod, "code");
});

test("isolation: another user cannot read or change this website's recommendations or proposals", async () => {
  await assert.rejects(call("get_seo_recommendations", { domain: "example.com" }, "intruder"), /not found|permission/i);
  await assert.rejects(call("propose_change", { domain: "example.com", method: "code", kind: "meta_title", after: "x", rationale: "long enough reason" }, "intruder"), /not found|permission/i);
});

test("scopes: a read-only connection cannot propose changes or queue work", async () => {
  await assert.rejects(call("propose_change", { domain: "example.com", method: "code", kind: "meta_title", after: "x", rationale: "long enough reason" }, "user-1", ["seo:read"]), /write scope/);
  await assert.rejects(call("run_skill_script", { name: "schema-markup", script: "scripts/validate_jsonld.mjs" }, "user-1", ["seo:read"]), /write scope/);
});

test("wordpress metadata: proposal -> approval -> apply -> verify -> rollback, with before/after and history", async () => {
  const wp = fakeWordPress();
  const created = await call("propose_change", { domain: "example.com", method: "wordpress", kind: "meta_title", target: { postId: 7 }, after: "New SEO title", rationale: "Title is missing on the page, see audit evidence", issueRuleId: "metadata.title_missing" });
  assert.equal(created.approvalRequired, true);
  const id = created.proposal.proposalId;
  const s = await site();
  let doc = await getProposalDoc(env.db, s, id);
  assert.equal(doc.before, "Old title");
  assert.equal(doc.after, "New SEO title");
  assert.equal(wp.calls.length, 0, "nothing sent to WordPress before approval");
  await assert.rejects(applyProposal(env.db, s, id, "user-1"), /Approve this change/);
  await approveProposal(env.db, s, id, "user-1");
  await applyProposal(env.db, s, id, "user-1");
  assert.equal(wp.meta.title, "New SEO title");
  assert.equal((await env.db.collection("wordpress_content").findOne({ wordpressPostId: 7 })).meta.title, "New SEO title");
  doc = await getProposalDoc(env.db, s, id);
  assert.equal(doc.status, "applied");
  assert.deepEqual(doc.history.map((h) => h.status), ["proposed", "approved", "applied"]);
  const verified = await recordVerification(env.db, s, id, "user-1", { passed: true, checks: [] });
  assert.equal(verified.passed, true);
  assert.equal((await getProposalDoc(env.db, s, id)).status, "verified");
  await rollbackProposal(env.db, s, id, "user-1");
  assert.equal(wp.meta.title, "Old title");
  assert.equal((await getProposalDoc(env.db, s, id)).status, "rolled_back");
  assert.ok((await env.db.collection("audit_logs").find({ proposalId: id }).toArray()).length >= 4, "every step is in the audit log");
  assert.ok(await env.db.collection("wordpress_sync_history").findOne({ proposalId: id, action: "rolled_back" }));
});

test("wordpress content: heading and link edits show a full before/after, reject stale or ambiguous edits, and roll back from the revision", async () => {
  const wp = fakeWordPress();
  const s = await site();
  const base = { domain: "example.com", method: "wordpress", target: { postId: 7 }, rationale: "Add an internal link to the shop page" };
  await assert.rejects(call("propose_change", { ...base, kind: "internal_link", edits: [{ find: "nonexistent", replace: "x" }] }), /not found in the current content/);
  const created = await call("propose_change", { ...base, kind: "internal_link", edits: [{ find: "Visit our shop", replace: 'Visit our <a href="/shop/">shop</a>' }] });
  const id = created.proposal.proposalId;
  const doc = await getProposalDoc(env.db, s, id);
  assert.equal(doc.before, "<h2>Hello</h2><p>Visit our shop</p>");
  assert.equal(doc.after, '<h2>Hello</h2><p>Visit our <a href="/shop/">shop</a></p>');
  await approveProposal(env.db, s, id, "user-1");
  wp.content += "<p>edited elsewhere</p>";
  await assert.rejects(applyProposal(env.db, s, id, "user-1"), /changed after the preview/);
  assert.equal((await getProposalDoc(env.db, s, id)).status, "failed");
  await approveProposal(env.db, s, id, "user-1");
  wp.content = "<h2>Hello</h2><p>Visit our shop</p>";
  await applyProposal(env.db, s, id, "user-1");
  assert.match(wp.content, /<a href="\/shop\/">/);
  await rollbackProposal(env.db, s, id, "user-1");
  assert.equal(wp.content, "<h2>Hello</h2><p>Visit our shop</p>");
  assert.throws(() => applyEdits("a b a", [{ find: "a", replace: "x" }]), /more than once/);
});

test("wordpress redirects, robots.txt and sitemap apply and roll back", async () => {
  const wp = fakeWordPress();
  const s = await site();
  const run = async (kind, after) => {
    const { proposal } = await call("propose_change", { domain: "example.com", method: "wordpress", kind, after, rationale: "Fix reported by the audit evidence" });
    await approveProposal(env.db, s, proposal.proposalId, "user-1");
    await applyProposal(env.db, s, proposal.proposalId, "user-1");
    return proposal.proposalId;
  };
  const r = await run("redirect", { source: "/old", target: "https://example.com/new", status: 301 });
  assert.equal(wp.redirects["/old"].target, "https://example.com/new");
  await rollbackProposal(env.db, s, r, "user-1");
  assert.equal(wp.redirects["/old"], undefined);
  const t = await run("robots_txt", "User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml");
  assert.match(wp.robots, /Sitemap/);
  await rollbackProposal(env.db, s, t, "user-1");
  assert.equal(wp.robots, "");
  const m = await run("sitemap", false);
  assert.equal(wp.sitemap, false);
  await rollbackProposal(env.db, s, m, "user-1");
  assert.equal(wp.sitemap, true);
  await assert.rejects(call("propose_change", { domain: "example.com", method: "wordpress", kind: "redirect", after: { source: "/x", target: "javascript:alert(1)" }, rationale: "Fix reported by the audit" }), /after must be/);
});

test("rejected and invalid moves: states cannot be skipped or reversed", async () => {
  fakeWordPress();
  const s = await site();
  const { proposal } = await call("propose_change", { domain: "example.com", method: "wordpress", kind: "meta_description", target: { postId: 7 }, after: "A good description of this page for search.", rationale: "Description is missing per audit" });
  await rejectProposal(env.db, s, proposal.proposalId, "user-1");
  await assert.rejects(approveProposal(env.db, s, proposal.proposalId, "user-1"), /cannot move/);
  await assert.rejects(applyProposal(env.db, s, proposal.proposalId, "user-1"), /Approve this change/);
  await assert.rejects(call("propose_change", { domain: "example.com", method: "wordpress", kind: "meta_title", target: { postId: 999 }, after: "x", rationale: "Because audit evidence says so" }), /published post/);
  await assert.rejects(call("propose_change", { domain: "example.com", method: "wordpress", kind: "meta_title", target: { postId: 7 }, after: "x", rationale: "short" }), /at least 10/);
});

test("code/GitHub flow: coding agent reads instructions only after approval, records a PR, then verification marks it verified", async () => {
  const s = await site();
  const { proposal } = await call("propose_change", { domain: "example.com", method: "code", kind: "meta_title", target: { url: "https://example.com/a", file: "app/a/page.tsx" }, after: "Example A | Example Co", rationale: "Page /a has no title in the saved crawl" });
  let got = await call("get_change_proposal", { domain: "example.com", proposalId: proposal.proposalId });
  assert.equal(got.mayImplement, false, "not approved yet");
  assert.match(got.proposal.instructions, /app\/a\/page\.tsx/);
  assert.match(got.proposal.instructions, /record_pull_request/);
  await assert.rejects(call("record_pull_request", { domain: "example.com", proposalId: proposal.proposalId, url: "https://github.com/o/r/pull/3" }), /cannot move/);
  await approveProposal(env.db, s, proposal.proposalId, "user-1");
  assert.equal((await call("get_change_proposal", { domain: "example.com", proposalId: proposal.proposalId })).mayImplement, true);
  await assert.rejects(call("record_pull_request", { domain: "example.com", proposalId: proposal.proposalId, url: "https://evil.example/o/r/pull/3" }), /GitHub, GitLab or Bitbucket/);
  await call("record_pull_request", { domain: "example.com", proposalId: proposal.proposalId, url: "https://github.com/o/r/pull/3" });
  assert.equal((await getProposalDoc(env.db, s, proposal.proposalId)).status, "pr_open");
  await assert.rejects(applyProposal(env.db, s, proposal.proposalId, "user-1"), /coding agent/);
  await recordVerification(env.db, s, proposal.proposalId, "user-1", { passed: false, checks: [{ name: "title matches", passed: false }] });
  assert.equal((await getProposalDoc(env.db, s, proposal.proposalId)).status, "pr_open", "failed verification leaves it open");
  await recordVerification(env.db, s, proposal.proposalId, "user-1", { passed: true, checks: [] });
  assert.equal((await getProposalDoc(env.db, s, proposal.proposalId)).status, "verified");
});

test("verification: compares the live page with what the change intended", async () => {
  const live = { facts: { status: 200, title: "Example A | Example Co", description: "d", canonical: "https://example.com/a", schemaTypes: ["FAQPage"], imagesMissingAlt: 0, headingCounts: { h1: 1 } }, issues: [{ ruleId: "schema.missing" }] };
  assert.equal(evaluate(live, { kind: "meta_title", value: "Example A | Example Co", ruleId: "metadata.title_missing" }).every((c) => c.passed), true);
  assert.equal(evaluate(live, { kind: "meta_title", value: "Other" }).some((c) => !c.passed), true);
  assert.equal(evaluate(live, { kind: "schema", value: JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage" }) }).every((c) => c.passed), true);
  assert.equal(evaluate(live, { kind: "schema", ruleId: "schema.missing", value: JSON.stringify({ "@type": "Product" }) }).filter((c) => !c.passed).length, 2);
  const fakeCheck = async () => ({ ok: true, result: { checkedAt: "t", ...live, ai: {} } });
  assert.equal((await verifyLivePage("example.com", "https://example.com/a", { kind: "canonical", value: "https://example.com/a" }, fakeCheck)).passed, true);
  assert.equal((await verifyLivePage("example.com", "https://evil.com/a", {}, fakeCheck)).ok, false, "only this website's pages");
});

test("approval gate: the agent can never confirm paid or write calls; only the user's approval runs them", async () => {
  const events = [];
  const result = await agentCall(env.db, "user-1", "save_keywords", { domain: "example.com", keywords: ["seo audit"], confirmed: true }, (e) => events.push(e));
  assert.equal(result.approvalRequired, true);
  assert.equal(await env.db.collection("seo_keyword_lists").countDocuments({}), 0, "nothing saved by the agent");
  const approval = events.find((e) => e.type === "approval");
  assert.ok(approval && approval.tool === "save_keywords");
  assert.equal(approval.args.confirmed, undefined, "confirmed is stripped from the model's arguments");
  await assert.rejects(runApproval(env.db, "intruder", approval.id), /not found/);
  const out = await runApproval(env.db, "user-1", approval.id);
  assert.equal(out.result.saved, 1);
  assert.equal(await env.db.collection("seo_keyword_lists").countDocuments({}), 1);
  await assert.rejects(runApproval(env.db, "user-1", approval.id), /not found|already used/, "single use");
});

test("agent context: knows the selected website, its saved data and auto-selects the matching skills", async () => {
  const ctx = await siteContext(env.db, "user-1", "example.com");
  assert.equal(ctx.openIssues, 3);
  assert.equal(ctx.integrations.wordpress, "connected");
  assert.equal(await siteContext(env.db, "intruder", "example.com"), null);
  const { text, skillsUsed } = await buildInstructions(env.db, "user-1", ctx, "please fix my schema markup and JSON-LD");
  assert.ok(skillsUsed.includes("schema-markup"));
  assert.match(text, /Example Co/);
  assert.match(text, /Skill: schema-markup/);
  assert.match(text, /Never invent metrics/);
});

test("skills tools: list, rank, read instructions and references through the shared tool surface", async () => {
  const listed = await call("list_seo_skills", { query: "structured data schema" });
  assert.equal(listed.skills[0].name, "schema-markup");
  const skill = await call("get_seo_skill", { name: "schema-markup" });
  assert.match(skill.instructions, /validate_jsonld/);
  assert.ok(skill.files.some((f) => f.path === "scripts/validate_jsonld.mjs"));
  assert.match((await call("get_seo_skill", { name: "schema-markup", path: "references/jsonld-templates.md" })).content, /FAQPage/);
  await assert.rejects(call("get_seo_skill", { name: "schema-markup", path: "../../etc/passwd" }), /not in the skill/);
});

test("worker jobs: scripts and site tests are queued, claimed with a lease, completed once, and only visible to their owner", async () => {
  const { jobId } = await call("run_skill_script", { name: "schema-markup", script: "scripts/validate_jsonld.mjs", args: ["input.json"], inputs: [{ name: "input.json", content: "{}" }] });
  await assert.rejects(call("run_skill_script", { name: "schema-markup", script: "SKILL.md" }), /not a script/);
  await assert.rejects(call("run_skill_script", { name: "schema-markup", script: "scripts/validate_jsonld.mjs", inputs: [{ name: "../x", content: "" }] }), /simple names/);
  const claimed = await claimJob(env.db, ["skill_script"]);
  assert.equal(claimed.jobId, jobId);
  assert.equal(claimed.payload.files.some((f) => f.path === "scripts/validate_jsonld.mjs"), true);
  assert.equal(await claimJob(env.db, ["skill_script"]), null, "a running job is not handed out twice");
  assert.equal(await completeJob(env.db, jobId, "wrong-token", { ok: true }), false);
  assert.equal(await completeJob(env.db, jobId, claimed.claimToken, { ok: true, result: { exitCode: 0 }, files: [{ name: "report.txt", contentType: "text/plain", base64: Buffer.from("hello").toString("base64") }, { name: "../evil", base64: "AA==" }] }), true);
  assert.equal(await completeJob(env.db, jobId, claimed.claimToken, { ok: false }), false, "completes once");
  const job = await getJob(env.db, "user-1", jobId);
  assert.equal(job.status, "succeeded");
  assert.deepEqual(job.files.map((f) => f.name), ["report.txt"]);
  assert.equal((await getJobFile(env.db, "user-1", jobId, "report.txt")).data.toString(), "hello");
  assert.equal(await getJob(env.db, "intruder", jobId), null);
  assert.equal(await getJobFile(env.db, "intruder", jobId, "report.txt"), null);
  const test1 = await call("run_site_tests", { domain: "example.com", url: "https://example.com/a", suites: ["seo", "accessibility"] });
  assert.deepEqual(test1.suites, ["seo", "accessibility"]);
  await assert.rejects(call("run_site_tests", { domain: "example.com", url: "https://evil.com/" }), /page on this website/);
});

test("worker jobs: an abandoned job is retried, then failed after the attempt limit", async () => {
  const { jobId } = await call("run_site_tests", { domain: "example.com", suites: ["seo"] });
  for (let i = 0; i < 3; i++) {
    assert.ok(await claimJob(env.db, ["site_test"]), `attempt ${i + 1}`);
    await env.db.collection("agent_jobs").updateOne({ jobId }, { $set: { leaseExpiresAt: new Date(Date.now() - 1000) } });
  }
  assert.equal(await claimJob(env.db, ["site_test"]), null);
  assert.equal((await getJob(env.db, "user-1", jobId)).status, "failed");
});

test("worker auth: needs the shared secret, compared safely", () => {
  const req = (h) => new Request("http://x/", { headers: h });
  assert.equal(workerAuthorized(req({ authorization: "Bearer " + "w".repeat(40) })), true);
  assert.equal(workerAuthorized(req({ authorization: "Bearer wrong" })), false);
  assert.equal(workerAuthorized(req({})), false);
  const saved = process.env.WORKER_SECRET; process.env.WORKER_SECRET = "short";
  assert.equal(workerAuthorized(req({ authorization: "Bearer short" })), false, "weak secrets are refused");
  process.env.WORKER_SECRET = saved;
});

test("site data tools still work through the unified runner (existing MCP tools are unaffected)", async () => {
  const out = await call("list_websites", {});
  assert.equal(out.websites[0].domain, "example.com");
  const issues = await call("get_audit_issues", { domain: "example.com", severity: "critical" });
  assert.equal(issues.totalOpen, 2);
});
