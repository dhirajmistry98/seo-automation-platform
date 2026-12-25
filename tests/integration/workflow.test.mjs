import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { startDb, seedSite } from "./harness.mjs";
import { runTool, TOOLS } from "../../src/lib/mcp/core-tools.ts";
import { applyProposal, approveProposal, applyEdits, getProposalDoc, rejectProposal, rollbackProposal, recordVerification, proposalIO } from "../../src/lib/agent/proposals.ts";
import { setWordPressTransport } from "../../src/lib/agent/wordpress.ts";
import { claimJob, completeJob, getJob, getJobFile, workerAuthorized } from "../../src/lib/agent/jobs.ts";
import { evaluate, verifyLivePage } from "../../src/lib/agent/verify.ts";
import { agentCall, runApproval } from "../../src/lib/agent/runner.ts";
import { buildInstructions, siteContext } from "../../src/lib/agent/context.ts";
import { AGENT_TOOLS } from "../../src/lib/agent/tools.ts";
import { applyMany, approveMany, compareRuns, resolutionStatus, startRun, MAX_BULK } from "../../src/lib/agent/resolution.ts";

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
  await assert.rejects(applyProposal(env.db, s, proposal.proposalId, "user-1"), /Approve this change/, "a recorded pull request is not applied a second time");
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


const schemaJson = JSON.stringify({ "@context": "https://schema.org", "@type": "Organization", name: "Example Co" });
const propose = (args) => call("propose_change", { domain: "example.com", method: "wordpress", target: { postId: 7, url: "https://example.com/hello/" }, rationale: "Evidence from the latest audit shows this is missing", ...args });

test("resolve all: status tracks each issue's fix, bulk approve and apply continue past failures, and each page is verified", async () => {
  fakeWordPress();
  await env.db.collection("seo_issues").insertOne({ organizationId: (await site()).organizationId, websiteDomain: "example.com", ruleId: "custom.unknown_rule", title: "Odd thing", severity: "notice", status: "open", pageUrl: "https://example.com/z", lastSeenAt: new Date() });
  const s = await site();
  let status = await call("get_resolution_status", { domain: "example.com" });
  assert.equal(status.openIssues, 4);
  assert.equal(status.rules.find((r) => r.ruleId === "metadata.title_missing").pages, 2);
  assert.ok(status.rules.every((r) => r.fix === "none"));
  const manual = status.rules.find((r) => r.ruleId === "custom.unknown_rule");
  assert.equal(manual.automatable, false);
  assert.match(manual.note, /manual/i);
  assert.equal(status.rules.find((r) => r.ruleId === "metadata.title_missing").automatable, true);

  const a = (await propose({ kind: "meta_title", after: "A better title", issueRuleId: "metadata.title_missing" })).proposal.proposalId;
  const b = (await propose({ kind: "schema", after: schemaJson, issueRuleId: "schema.missing" })).proposal.proposalId;
  const c = (await propose({ kind: "meta_description", after: "A clear description of the page", issueRuleId: "metadata.description_missing" })).proposal.proposalId;
  status = await resolutionStatus(env.db, s);
  assert.equal(status.rules.find((r) => r.ruleId === "metadata.title_missing").fix, "proposed");
  assert.equal(status.proposals.proposed, 3);

  const approved = await approveMany(env.db, s, [a, b, "does-not-exist", a, 42], "user-1");
  assert.deepEqual(approved.map((r) => [r.id === a ? "a" : r.id === b ? "b" : r.id, r.ok]), [["a", true], ["b", true], ["does-not-exist", false]]);

  const checks = [];
  const verify = async (_domain, url, expectation) => { checks.push({ url, kind: expectation.kind, ruleId: expectation.ruleId }); return { ok: true, passed: expectation.kind === "meta_title", url, checks: [{ name: "stub", passed: expectation.kind === "meta_title" }] }; };
  const applied = await applyMany(env.db, s, [c, a, b], "user-1", verify); // c was never approved
  assert.equal(applied[0].ok, false);
  assert.match(applied[0].error, /Approve this change/);
  assert.deepEqual(applied.slice(1).map((r) => [r.ok, r.verified]), [[true, true], [true, false]]);
  assert.deepEqual(checks.map((x) => x.kind).sort(), ["meta_title", "schema"]);
  assert.equal(checks.find((x) => x.kind === "meta_title").ruleId, "metadata.title_missing");
  assert.equal((await getProposalDoc(env.db, s, a)).status, "verified");
  assert.equal((await getProposalDoc(env.db, s, b)).status, "applied", "a page that does not pass verification stays 'applied'");
  assert.equal((await getProposalDoc(env.db, s, c)).status, "proposed");

  status = await resolutionStatus(env.db, s);
  assert.equal(status.rules.find((r) => r.ruleId === "metadata.title_missing").fix, "verified");
  assert.equal(status.rules.find((r) => r.ruleId === "schema.missing").fix, "applied");
  assert.equal(status.openIssues, 4, "fixes alone never close issues: only a new audit does");
});

test("resolve all: with no ids, apply takes every approved WordPress change (capped), and only that", async () => {
  const wp = fakeWordPress();
  const s = await site();
  const a = (await propose({ kind: "meta_title", after: "Title one", issueRuleId: "metadata.title_missing" })).proposal.proposalId;
  await propose({ kind: "meta_description", after: "Never approved description" });
  const code = (await call("propose_change", { domain: "example.com", method: "code", kind: "meta_title", target: { url: "https://example.com/" }, after: "Code title", rationale: "Evidence from the audit shows it is missing" })).proposal.proposalId;
  await approveMany(env.db, s, [a, code], "user-1");
  const out = await applyMany(env.db, s, undefined, "user-1", async () => ({ ok: false, error: "offline" }));
  assert.deepEqual(out.map((r) => [r.id, r.ok, r.verified]), [[a, true, false]]);
  assert.equal(wp.meta.title, "Title one");
  assert.equal(wp.meta.description, "", "unapproved changes are never sent");
  assert.equal((await getProposalDoc(env.db, s, code)).status, "approved", "code changes are left for the coding agent");
  assert.equal(MAX_BULK, 50);
  const many = await approveMany(env.db, s, Array.from({ length: 80 }, (_, i) => `id-${i}`), "user-1");
  assert.equal(many.length, 50);
});

test("re-audit: issues are resolved only when the new audit no longer finds them; before/after comes from the audits", async () => {
  const s = await site();
  const scope = { organizationId: s.organizationId, websiteDomain: "example.com" };
  const auditId = "audit-2", jobId = "job-2";
  await env.db.collection("seo_audits").insertOne({ ...scope, auditId, status: "queued" });
  const runId = await startRun(env.db, s, "user-1", { auditId, jobId });
  assert.equal(await startRun(env.db, s, "user-1", { auditId, jobId }), runId, "the first snapshot is kept");
  let status = await resolutionStatus(env.db, s);
  assert.equal(status.lastRun.phase, "running");
  await env.db.collection("seo_issues").updateMany({ ...scope, ruleId: "metadata.title_missing" }, { $set: { status: "resolved" } });
  status = await resolutionStatus(env.db, s);
  assert.equal(status.lastRun.phase, "running", "nothing is reported until the audit has finished");
  await env.db.collection("seo_audits").updateOne({ auditId }, { $set: { status: "completed" } });
  await env.db.collection("seo_issues").insertOne({ ...scope, ruleId: "links.new_problem", title: "New", severity: "warning", status: "open", pageUrl: "https://example.com/n", lastSeenAt: new Date() });
  status = await resolutionStatus(env.db, s);
  const result = status.lastRun.result;
  assert.equal(status.lastRun.phase, "completed");
  assert.deepEqual([result.openBefore, result.openAfter, result.resolvedIssues], [3, 2, 2]);
  assert.deepEqual(result.resolved.map((r) => [r.ruleId, r.before, r.after]), [["metadata.title_missing", 2, 0]]);
  assert.deepEqual(result.stillOpen.map((r) => r.ruleId), ["schema.missing"]);
  assert.deepEqual(result.newIssues.map((r) => r.ruleId), ["links.new_problem"]);
  await env.db.collection("seo_audits").insertOne({ ...scope, auditId: "audit-3", status: "queued" });
  await startRun(env.db, s, "user-1", { auditId: "audit-3", jobId: "job-3" });
  await env.db.collection("seo_audits").updateOne({ auditId: "audit-3" }, { $set: { status: "failed", error: "site unreachable" } });
  const failed = (await resolutionStatus(env.db, s)).lastRun;
  assert.equal(failed.phase, "failed");
  assert.match(failed.error, /unreachable/);
});

test("re-audit: compareRuns handles partial fixes and an empty site", () => {
  const row = (ruleId, pages) => ({ ruleId, title: ruleId, severity: "warning", pages });
  const out = compareRuns([row("a", 5), row("b", 1)], [row("a", 2), row("c", 1)]);
  assert.deepEqual([out.openBefore, out.openAfter, out.resolvedIssues], [6, 3, 4]);
  assert.deepEqual(out.resolved.map((r) => [r.ruleId, r.after]), [["a", 2], ["b", 0]]);
  assert.deepEqual(compareRuns([], []), { openBefore: 0, openAfter: 0, resolvedIssues: 0, resolved: [], stillOpen: [], newIssues: [] });
});

test("resolve all: status is private to the site's members and available to read-only connections", async () => {
  await assert.rejects(call("get_resolution_status", { domain: "example.com" }, "intruder"), /not found|permission/i);
  const out = await call("get_resolution_status", { domain: "example.com" }, "user-1", ["seo:read"]);
  assert.equal(out.openIssues, 3);
  assert.ok(!JSON.stringify(out).includes("ownerId"));
});

// ---- AI agent: token budget, batch proposals by URL, and the real agent loop with a scripted model ----
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { APICallError } from "@ai-sdk/provider";
import { runAgent, maxOutputTokens, proposalCards, isApprovalIntent } from "../../src/lib/agent/runner.ts";
import { routeTools, isFixIntent } from "../../src/lib/agent/routing.ts";

const FIX_MESSAGE = "Review my open SEO issues and propose fixes";
async function seedIssues(n = 120) {
  const s = await site();
  const rules = ["metadata.title_missing", "metadata.description_missing", "schema.missing", "headings.h1_missing", "images.alt_missing", "custom.unknown_rule"];
  await env.db.collection("seo_issues").insertMany(Array.from({ length: n }, (_, i) => ({ organizationId: s.organizationId, websiteDomain: "example.com", ruleId: rules[i % rules.length], title: `Issue ${rules[i % rules.length]}`, severity: ["critical", "warning", "notice"][i % 3], status: "open", pageUrl: i % 6 === 0 ? "https://example.com/hello/" : `https://example.com/page-${i}`, evidence: "Evidence text about the page that is fairly detailed and long enough to matter here", recommendation: "Fix it by doing the right thing on this page.", description: "A longer description of why this issue matters for search visibility.", lastSeenAt: new Date() })));
}
const usage = { inputTokens: { total: 10, noCache: 10 }, outputTokens: { total: 5, text: 5 } };
const finish = (reason) => ({ type: "finish", finishReason: { unified: reason, raw: reason }, usage });
const stream = (chunks) => ({ stream: simulateReadableStream({ chunks: [{ type: "stream-start", warnings: [] }, ...chunks] }) });
const toolCall = (toolName, input) => stream([{ type: "tool-call", toolCallId: `call-${toolName}`, toolName, input: JSON.stringify(input) }, finish("tool-calls")]);
const textReply = (text) => stream([{ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: text }, { type: "text-end", id: "t" }, finish("stop")]);
const runScripted = (steps, message = FIX_MESSAGE) => {
  const events = [];
  let call = 0;
  const model = new MockLanguageModelV4({ doStream: async () => { const step = steps[Math.min(call, steps.length - 1)]; call += 1; return typeof step === "function" ? step() : step; } });
  return runAgent({ db: env.db, userId: "user-1", domain: "example.com", message, history: [], languageModel: model, emit: (e) => events.push(e) }).then((out) => ({ out, events, model }));
};

test("agent budget: a fix request sends the model a small prompt, 3-5 tools and a small output reserve", async () => {
  await seedIssues();
  assert.ok(isFixIntent(FIX_MESSAGE) && isFixIntent("resolve all my issues") && !isFixIntent("compare my keywords with competitors"));
  const names = routeTools(FIX_MESSAGE, TOOLS, 22, { prefetched: true }).map((t) => t.name);
  assert.deepEqual(names.sort(), ["get_seo_skill", "propose_changes", "verify_change"]);
  assert.ok(!routeTools(FIX_MESSAGE, TOOLS).some((t) => /business|local_rank/.test(t.name)), "'review' must not pull in Google Business review tools");
  assert.equal(maxOutputTokens(), 1500);
  const { model } = await runScripted([textReply("ok")]);
  const sent = model.doStreamCalls[0];
  const size = JSON.stringify(sent.prompt).length + JSON.stringify(sent.tools).length;
  assert.ok(size < 11_000, `prompt + tools should be about 2,500 tokens, got ${size} characters`);
  assert.equal(sent.maxOutputTokens, 1500);
  assert.equal(sent.tools.length, 5, "3 fix tools + the 2 WordPress read tools, because the saved issues include a heading fix on a connected WordPress site");
});

test("auto-fix: proposes, applies and verifies safe fixes by itself, and holds back changes that could remove the site from Google", async () => {
  const wp = fakeWordPress();
  await seedIssues();
  const { runAutoFix, isSafeToAutoApply } = await import("../../src/lib/agent/autofix.ts");
  assert.equal(isSafeToAutoApply({ kind: "robots_txt", after: "User-agent: *\nDisallow: /" }, "example.com").ok, false);
  assert.equal(isSafeToAutoApply({ kind: "redirect", after: { source: "/a", target: "https://evil.example.net/" } }, "example.com").ok, false);
  assert.equal(isSafeToAutoApply({ kind: "redirect", after: { source: "/a", target: "https://www.example.com/b" } }, "example.com").ok, true);
  assert.equal(isSafeToAutoApply({ kind: "meta_title", after: "A good title" }, "example.com").ok, true);
  const steps = [
    toolCall("propose_changes", { domain: "example.com", changes: [
      { method: "wordpress", kind: "meta_title", target: { url: "https://example.com/hello/" }, after: "Hello from Example Co | SEO help", rationale: "The page has no title tag, which is critical.", issueRuleId: "metadata.title_missing" },
      { method: "wordpress", kind: "robots_txt", after: "User-agent: *\nDisallow: /", rationale: "Pretend the model suggested blocking everything.", issueRuleId: "technical.robots_missing" },
    ] }),
    textReply("Done."),
  ];
  let call = 0;
  const languageModel = new MockLanguageModelV4({ doStream: async () => steps[Math.min(call++, steps.length - 1)] });
  const s = await site();
  await env.db.collection("websites").updateOne({ _id: s._id }, { $set: { autoFix: { enabled: true } } });
  const run = await runAutoFix(env.db, { ...s, ownerId: "user-1" }, { languageModel, check: async (_d, url) => ({ ok: true, passed: true, url, checks: [] }) });
  assert.equal(run.proposed, 2);
  assert.equal(run.applied, 1, "only the safe change is applied");
  assert.equal(run.verified, 1, "and it is re-checked on the live page");
  assert.equal(wp.meta.title, "Hello from Example Co | SEO help", "WordPress really received the new title");
  assert.equal(wp.robots, "", "the robots.txt that blocks the whole site was not sent");
  assert.match(run.heldForPerson[0].reason, /blocks the whole site/);
  const held = await env.db.collection("agent_change_proposals").findOne({ kind: "robots_txt" });
  assert.equal(held.status, "proposed", "the held change waits for a person in Changes");
  const done = await env.db.collection("agent_change_proposals").findOne({ kind: "meta_title" });
  assert.equal(done.status, "verified");
  assert.ok(["openai/gpt-oss-20b", "openai/gpt-oss-120b"].includes(run.model));
  const idle = await runAutoFix(env.db, { ...s, ownerId: "user-1", wordpressReady: false, pluginTokenEncrypted: undefined, verifiedAt: undefined, url: undefined, snippetInstalledAt: undefined }, { languageModel });
  assert.match(idle.note, /Connect WordPress or GitHub/, "without a connection nothing is attempted");
});

test("agent: rejected fixes are reported with their reason, and WordPress read tools are offered only when body edits are needed", async () => {
  const { rejectedChanges } = await import("../../src/lib/agent/runner.ts");
  const out = rejectedChanges("propose_changes", { results: [{ ok: true, proposalId: "a" }, { ok: false, error: "This page is not in the synced WordPress content." }] }, { changes: [{ target: { url: "https://example.com/a" } }, { target: { url: "https://example.com/b" } }] });
  assert.deepEqual(out, [{ url: "https://example.com/b", error: "This page is not in the synced WordPress content." }]);
  assert.deepEqual(routeTools(FIX_MESSAGE, TOOLS, 22, { prefetched: true, wordpress: true }).map((t) => t.name).sort(), ["get_seo_skill", "list_wordpress_content", "propose_changes", "read_wordpress_post", "verify_change"]);
  await seedIssues();
  const list = await call("list_wordpress_content", { domain: "example.com" });
  assert.ok(list.total >= 1 && list.items[0].postId, "synced posts are listed with their post id");
});

test("agent: typing 'approved' shows the waiting fixes with the right buttons for WordPress or code, and never calls the model", async () => {
  await env.db.collection("agent_change_proposals").deleteMany({ websiteDomain: "example.com" });
  const s = await site();
  await env.db.collection("agent_change_proposals").insertMany([
    { proposalId: "p-wp", ownerId: "user-1", organizationId: s.organizationId, websiteDomain: "example.com", kind: "meta_title", method: "wordpress", status: "proposed", target: { url: "https://example.com/hello/" }, after: "T", rationale: "reason here ok", createdAt: new Date() },
    { proposalId: "p-code", ownerId: "user-1", organizationId: s.organizationId, websiteDomain: "example.com", kind: "meta_title", method: "code", status: "proposed", target: { url: "https://example.com/blog/x" }, after: "T", rationale: "reason here ok", createdAt: new Date() },
  ]);
  const { out, events, model } = await runScripted([textReply("should not be used")], "approved");
  assert.equal(model.doStreamCalls.length, 0, "no model call, no tokens spent");
  assert.match(out.answer, /buttons below/);
  assert.match(out.answer, /WordPress change/);
  assert.match(out.answer, /Connect GitHub|Open pull requests/, "code fixes explain how they get applied");
  assert.equal(events.find((e) => e.type === "proposals").items.length, 2);
  assert.ok(isApprovalIntent("Approved.") && isApprovalIntent("yes") && !isApprovalIntent("approve the fix for my homepage title"));
  await env.db.collection("agent_change_proposals").deleteMany({ websiteDomain: "example.com" });
});

test("agent: pages that already have a proposal are skipped and the rest are reported, so big sites are fixed in batches", async () => {
  await seedIssues(240);
  const first = await call("get_seo_recommendations", { domain: "example.com", detail: "brief", severity: "warning" });
  const group = first.recommendations[0];
  assert.ok(group.stillToDo > 3 && first.moreAfterThisBatch > 0, "more pages remain than one batch covers");
  const taken = group.examples.map((e) => e.url);
  const s = await site();
  await env.db.collection("agent_change_proposals").insertMany(taken.map((url) => ({ organizationId: s.organizationId, websiteDomain: "example.com", issueRuleId: group.ruleId, status: "proposed", target: { url } })));
  const second = await call("get_seo_recommendations", { domain: "example.com", detail: "brief", severity: "warning" });
  const again = second.recommendations.find((r) => r.ruleId === group.ruleId);
  assert.equal(again.stillToDo, group.stillToDo - taken.length);
  assert.ok(again.examples.every((e) => !taken.includes(e.url)), "already-proposed pages are not offered again");
  await env.db.collection("agent_change_proposals").deleteMany({ websiteDomain: "example.com" });
});

test("agent: saved recommendations are prefetched into the prompt with postId and current value; manual items are marked", async () => {
  await seedIssues();
  const { model, events } = await runScripted([textReply("ok")]);
  const system = JSON.stringify(model.doStreamCalls[0].prompt[0]);
  assert.match(system, /metadata\.title_missing/);
  assert.match(system, /\\"postId\\":7/);
  assert.match(system, /\\"current\\":\\"Old title\\"/);
  const notices = await call("get_seo_recommendations", { domain: "example.com", detail: "brief", severity: "notice" });
  assert.equal(notices.recommendations.find((r) => r.ruleId === "custom.unknown_rule").method, "manual");
  assert.equal(events.find((e) => e.type === "tool").name, "get_seo_recommendations", "the prefetch is shown as a tool call");
  const brief = await call("get_seo_recommendations", { domain: "example.com", detail: "brief" });
  assert.ok(brief.recommendations.length <= 5 && brief.recommendations.every((r) => r.examples.length <= 3) && brief.recommendations.reduce((n, r) => n + r.examples.length, 0) <= 10);
  assert.equal(brief.recommendations.find((r) => r.ruleId === "metadata.title_missing").method, "wordpress");
  const full = await call("get_seo_recommendations", { domain: "example.com" });
  assert.ok(full.recommendations[0].implementation, "external MCP clients still get the full form by default");
  await env.db.collection("websites").updateOne({ domain: "example.com" }, { $unset: { pluginTokenEncrypted: "" } });
  assert.equal((await call("get_seo_recommendations", { domain: "example.com", detail: "brief" })).recommendations.find((r) => r.ruleId === "metadata.title_missing").method, "guide");
});

test("agent loop: model proposes fixes in one batch, the chat gets before/after cards, nothing is applied", async () => {
  await seedIssues();
  const wp = fakeWordPress();
  const { out, events } = await runScripted([
    toolCall("propose_changes", { domain: "example.com", changes: [
      { method: "wordpress", kind: "meta_title", target: { url: "http://www.example.com/hello" }, after: "Hello: SEO audit tips", rationale: "The audit found no title tag on this page.", issueRuleId: "metadata.title_missing" },
      { method: "wordpress", kind: "meta_description", target: { url: "https://example.com/not-synced/" }, after: "A description", rationale: "The audit found no meta description here." },
      { method: "code", kind: "schema", target: { url: "https://example.com/" }, after: "{\"@type\":\"Organization\"}", rationale: "The audit found no structured data." },
    ] }),
    textReply("I recorded 2 fixes."),
  ]);
  assert.equal(out.answer, "I recorded 2 fixes.");
  const cards = events.find((e) => e.type === "proposals").items;
  assert.equal(cards.length, 3, "the page that is not in the WordPress sync is recorded as a code change instead of failing");
  assert.equal(cards.find((c) => c.kind === "meta_description").method, "code");
  const title = cards.find((c) => c.kind === "meta_title");
  assert.deepEqual([title.before, title.after, title.url, title.status, title.method], ["Old title", "Hello: SEO audit tips", "https://example.com/hello/", "proposed", "wordpress"]);
  assert.equal(wp.calls.length, 0, "the agent never changes the site");
  assert.deepEqual(events.map((e) => e.type).filter((t) => ["start", "proposals", "text", "done"].includes(t)), ["start", "proposals", "text", "done"]);
  const result = events.find((e) => e.type === "result" && e.name === "propose_changes");
  assert.match(result.summary, /"recorded":3/);
  assert.equal((await proposalCards(env.db, "intruder", cards.map((c) => c.proposalId))).length, 0, "cards are private to their owner");
});

test("agent loop: a provider rate limit (429) is retried instead of failing the request", async () => {
  await seedIssues(12);
  const limited = () => { throw new APICallError({ message: "Rate limit reached for model", url: "https://api.groq.com", requestBodyValues: {}, statusCode: 429, responseHeaders: { "retry-after": "1" }, isRetryable: true }); };
  const { out, model } = await runScripted([limited, textReply("Here is the result.")]);
  assert.equal(out.answer, "Here is the result.");
  assert.equal(model.doStreamCalls.length, 2);
});

test("agent: batch proposals are checked, limited, private and need the write scope", async () => {
  await assert.rejects(call("propose_changes", { domain: "example.com", changes: [] }), /1-10/);
  await assert.rejects(call("propose_changes", { domain: "example.com", changes: [{ method: "code", kind: "meta_title", after: "x", rationale: "long enough reason" }] }, "intruder"), /not found|permission/i);
  await assert.rejects(call("propose_changes", { domain: "example.com", changes: [{ method: "code", kind: "meta_title", after: "x", rationale: "long enough reason" }] }, "user-1", ["seo:read"]), /write scope/);
  const out = await call("propose_changes", { domain: "example.com", changes: Array.from({ length: 14 }, (_, i) => ({ method: "code", kind: "meta_title", target: { url: `https://example.com/p${i}` }, after: `Title ${i}`, rationale: "The audit found no title on this page." })) });
  assert.equal(out.recorded, 10, "at most 10 per call");
  assert.equal(out.approvalRequired, true);
  const bad = await call("propose_changes", { domain: "example.com", changes: [{ method: "code", kind: "nope", rationale: "long enough reason" }, { method: "code", kind: "meta_title", after: "ok", rationale: "long enough reason" }] });
  assert.deepEqual([bad.recorded, bad.failed], [1, 1]);
  assert.match(bad.results[0].error, /Unsupported/);
});

test("users never see setup details: an unavailable worker or model gives a plain message and the detail goes to the server log", async () => {
  const saved = { secret: process.env.WORKER_SECRET, groq: process.env.GROQ_API_KEY, router: process.env.OPENROUTER_API_KEY, gemini: process.env.GEMINI_API_KEY };
  const warn = console.warn; const logged = []; console.warn = (...a) => { logged.push(a.join(" ")); };
  try {
    delete process.env.WORKER_SECRET;
    for (const [name, args] of [["run_site_tests", { domain: "example.com" }], ["run_skill_script", { name: "schema-markup", script: "scripts/validate_jsonld.mjs" }]]) {
      await assert.rejects(call(name, args), (error) => { assert.match(error.message, /temporarily unavailable/); assert.doesNotMatch(error.message, /WORKER_SECRET|deployment|docs\//); return true; });
    }
    assert.ok(logged.some((line) => line.includes("WORKER_SECRET")), "the operator still gets the detail in the log");
    delete process.env.GROQ_API_KEY; delete process.env.OPENROUTER_API_KEY; delete process.env.GEMINI_API_KEY;
    await assert.rejects(runAgent({ db: env.db, userId: "user-1", domain: "example.com", message: "hello", history: [], emit: () => {} }), (error) => { assert.match(error.message, /temporarily unavailable/); assert.doesNotMatch(error.message, /GROQ_API_KEY/); return true; });
  } finally {
    console.warn = warn;
    for (const [key, value] of [["WORKER_SECRET", saved.secret], ["GROQ_API_KEY", saved.groq], ["OPENROUTER_API_KEY", saved.router], ["GEMINI_API_KEY", saved.gemini]]) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test("a created WordPress token is not a connection until the plugin has contacted SEO Studio", async () => {
  const { wordpressReady } = await import("../../src/lib/agent/wordpress.ts");
  const base = { domain: "example.com", url: "https://example.com/", verifiedAt: new Date(), pluginTokenEncrypted: "enc" };
  assert.equal(wordpressReady(base), false, "token only: still not connected");
  assert.equal(wordpressReady({ ...base, pluginConnectedAt: new Date() }), true);
  assert.equal(wordpressReady({ ...base, pluginConnectedAt: null }), false, "rotating the token disconnects until the plugin syncs again");
});

test("platforms: a builder site gets exact values and click steps, not change proposals; WordPress and code keep their own paths", async () => {
  const { applyModeFor, platformById, platformForCms, platformSteps, PLATFORMS } = await import("../../src/lib/agent/platforms.ts");
  assert.equal(applyModeFor(platformById("shopify"), { wordpress: false, github: false }), "guide");
  assert.equal(applyModeFor(platformById("shopify"), { wordpress: false, github: true }), "github", "a connected repository can always apply changes");
  assert.equal(applyModeFor(platformById("wordpress"), { wordpress: false, github: false }), "unknown", "WordPress chosen but not connected yet: ask the user to connect it");
  assert.equal(applyModeFor(platformById("wordpress"), { wordpress: true, github: false }), "plugin");
  assert.equal(applyModeFor(null, { wordpress: false, github: false }), "unknown");
  assert.equal(platformForCms("Shopify").id, "shopify");
  assert.equal(platformForCms("WordPress").id, "wordpress");
  assert.match(platformSteps(platformById("shopify"), "meta_description"), /Search engine listing/);
  assert.ok(platformSteps(platformById("other"), "redirect").length > 20, "an unknown platform still gets a generic step");
  assert.equal(new Set(PLATFORMS.map((p) => p.id)).size, PLATFORMS.length);

  await seedIssues();
  const before = await env.db.collection("websites").findOne({ domain: "example.com" });
  await env.db.collection("websites").updateOne({ domain: "example.com" }, { $unset: { pluginTokenEncrypted: "" }, $set: { platform: "shopify" } });
  const brief = await call("get_seo_recommendations", { domain: "example.com", detail: "brief" });
  assert.equal(brief.applyMode, "guide");
  assert.equal(brief.platform, "Shopify");
  assert.match(brief.guideNote, /Do not call propose_changes/);
  const title = brief.recommendations.find((r) => r.ruleId === "metadata.title_missing");
  assert.equal(title.method, "guide");
  assert.match(title.fix, /Online Store/);
  assert.ok(!routeTools(FIX_MESSAGE, TOOLS, 22, { prefetched: true, guide: true }).some((t) => t.name === "propose_changes"), "the model cannot record proposals for a site SEO Studio cannot edit");
  await env.db.collection("websites").updateOne({ domain: "example.com" }, { $set: { pluginTokenEncrypted: before.pluginTokenEncrypted }, $unset: { platform: "" } });
});

test("proposals: code edits must match the live page, show a real before and after, and a second pending fix for the same field is refused", async () => {
  const original = proposalIO.fetchPage;
  proposalIO.fetchPage = async (url) => { if (url.includes("missing")) throw new Error("404"); return "<html><body><h1>Real heading text</h1></body></html>"; };
  const tryCall = (name, args) => call(name, args).catch((error) => ({ error: error.message }));
  try {
    const base = { domain: "example.com", method: "code", kind: "heading", rationale: "The page needs a clearer main heading." };
    const invented = await tryCall("propose_change", { ...base, target: { url: "https://example.com/a/" }, edits: [{ find: "<h1>Invented heading</h1>", replace: "<h1>New</h1>" }] });
    assert.match(JSON.stringify(invented), /not on that page/);
    const gone = await tryCall("propose_change", { ...base, target: { url: "https://example.com/missing/" }, edits: [{ find: "Real heading text", replace: "New" }] });
    assert.match(JSON.stringify(gone), /Could not open/);
    const ok = await tryCall("propose_change", { ...base, target: { url: "https://example.com/a/" }, edits: [{ find: "Real heading text", replace: "A better heading" }] });
    const doc = await env.db.collection("agent_change_proposals").findOne({ proposalId: ok.proposalId ?? ok.proposal?.proposalId });
    assert.ok(doc, JSON.stringify(ok));
    assert.equal(doc.before, "Real heading text");
    assert.equal(doc.after, "A better heading");
    const first = await tryCall("propose_change", { domain: "example.com", method: "code", kind: "meta_title", target: { url: "https://example.com/dup/" }, after: "First title for the page", rationale: "The title is missing from this page." });
    assert.ok(first.proposalId ?? first.proposal);
    const second = await tryCall("propose_change", { domain: "example.com", method: "code", kind: "meta_title", target: { url: "https://example.com/dup/" }, after: "Second title for the page", rationale: "The title is missing from this page." });
    assert.match(JSON.stringify(second), /already has a meta title fix/);
  } finally { proposalIO.fetchPage = original; }
});

test("agent: resolving issues with nothing connected asks how to connect, recommending what fits the website, without a model call", async () => {
  await env.db.collection("websites").updateOne({ domain: "example.com" }, { $unset: { pluginTokenEncrypted: "", pluginConnectedAt: "" }, $set: { platform: "shopify" } });
  const ask = async (platform) => {
    if (platform !== undefined) await env.db.collection("websites").updateOne({ domain: "example.com" }, { $set: { platform } });
    const events = [];
    const out = await runAgent({ db: env.db, userId: "user-1", domain: "example.com", message: "Resolve all my open SEO issues", history: [], emit: (event) => events.push(event) });
    return { out, connect: events.find((event) => event.type === "connect") };
  };
  const shopify = await ask();
  assert.equal(shopify.out.model, "none");
  assert.deepEqual({ platform: shopify.connect.platform, recommended: shopify.connect.recommended }, { platform: "Shopify", recommended: "script" });
  assert.equal((await ask("wordpress")).connect.recommended, "wordpress");
  assert.equal((await ask("nextjs")).connect.recommended, "github");
  assert.equal(await env.db.collection("agent_change_proposals").countDocuments(), 0);
});
