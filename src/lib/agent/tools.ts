/**
 * Tools shared by the in-app agent and external MCP clients: skills, recommendations, change proposals,
 * live verification and worker jobs. Both call runAgentTool, so they get the same checks and the same data.
 */
import type { Db } from "mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { rankSkills } from "@/lib/skills/select";
import { enabledSkills, getSkill } from "@/lib/skills/store";
import { fileBytes } from "@/lib/skills/bundle";
import { guideFor } from "./guides";
import { SITE_TEST_SUITES, type SiteTestSuite } from "./tool-defs";
import { enqueueJob, ensureJobIndexes, getJob, siteTestPayload, skillScriptPayload, workerConfigured } from "./jobs";
import { createProposal, getProposal, getProposalDoc, listProposals, pageKey, postsByUrl, recordPullRequest, recordVerification, type Site } from "./proposals";
import { verifyLivePage, hostMatches } from "./verify";
import { verifyScriptPage } from "./verify-script";
import { wordpressReady, wpRequest } from "./wordpress";
import { applyModeFor, platformById, platformForCms, platformSteps } from "./platforms";
import { scriptCan } from "./snippet";
import { excerpt, findRepoFiles, getConnection, readRepoFile, GithubError } from "./github";
import { resolutionStatus } from "./resolution";
import { normalizeUrl } from "@/lib/seo/page-check";

export type ToolContext = { db: Db; userId: string; scopes: string[]; origin?: string };
export { AGENT_TOOLS, AGENT_TOOL_NAMES } from "./tool-defs";

const cleanDomain = (value: unknown) => {
  if (typeof value !== "string" || value.length > 253) return "";
  const host = value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/, 1)[0].replace(/\.$/, "");
  return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host) && host.includes(".") && !host.includes("..") ? host : "";
};

async function siteFor(ctx: ToolContext, args: Record<string, unknown>, permission: "reports.read" | "content.edit" | "audit.run") {
  const name = cleanDomain(args.domain);
  if (!name) throw new Error("Pass a valid domain returned by list_websites.");
  const { website } = await findAccessibleWebsite(ctx.db, ctx.userId, name, permission);
  if (!website || website.active === false) throw new Error("Website not found or this account does not have the required permission.");
  return website as unknown as Site & { url?: string };
}

/** For a code change: tells the model (and so the user) whether SEO Studio can open the pull request itself. */
async function codeAccessNote(db: Db, site: Site, method: unknown) {
  if (method !== "code") return {};
  return (await getConnection(db, site))
    ? { codeAccess: "github", codeAccessNote: "Approving opens a pull request in the connected GitHub repository; nothing is live until the user merges it." }
      : { codeAccess: "not_connected", codeAccessNote: "GitHub is not connected, so SEO Studio cannot apply this itself. Tell the user to connect GitHub in Dashboard > AI agent > Connections (or connect WordPress), or implement it with their coding agent." };
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export async function runAgentTool(ctx: ToolContext, name: string, args: Record<string, unknown>): Promise<unknown> {
  const { db, userId } = ctx;
  if (name === "list_seo_skills") {
    const skills = (await enabledSkills(db, userId)).map((skill) => ({ name: skill.name, description: skill.description, origin: skill.origin, license: skill.license ?? null, scripts: skill.files.filter((f) => /^scripts\//.test(f.path)).map((f) => f.path) }));
    const query = text(args.query, 300);
    return { skills: query ? rankSkills(skills, query, 8).map((item) => ({ ...item, matchScore: item.score })) : skills, note: "Read a skill with get_seo_skill before using it." };
  }
  if (name === "get_seo_skill") {
    const skill = await getSkill(db, userId, text(args.name, 64));
    if (!skill) throw new Error("Skill not found. Use list_seo_skills.");
    const path = text(args.path, 200);
    if (!path) return { name: skill.name, description: skill.description, license: skill.license ?? null, compatibility: skill.compatibility ?? null, allowedTools: skill.allowedTools, instructions: skill.body, files: skill.files.filter((f) => f.path !== "SKILL.md").map((f) => ({ path: f.path, size: f.size, binary: f.encoding === "base64" })) };
    const file = skill.files.find((f) => f.path === path);
    if (!file) throw new Error("That file is not in the skill.");
    if (file.encoding === "base64") return { path, binary: true, size: file.size, note: "Binary assets cannot be shown; use them from a script." };
    return { path, content: fileBytes(file).toString("utf8").slice(0, 60_000), truncated: file.size > 60_000 };
  }
  if (name === "run_skill_script") {
    if (!workerConfigured()) { console.warn("Worker unavailable: WORKER_SECRET is not set."); throw new Error("Sandboxed scripts are temporarily unavailable. Please try again later."); }
    const limit = await consumeRateLimit(db, "agent-script", userId, 20, 60 * 60_000);
    if (!limit.allowed) throw new Error(`Script limit reached. Try again in ${limit.retryAfterSeconds} seconds.`);
    const skill = await getSkill(db, userId, text(args.name, 64));
    if (!skill) throw new Error("Skill not found. Use list_seo_skills.");
    const inputs = Array.isArray(args.inputs) ? args.inputs.map((item) => ({ name: text((item as Record<string, unknown>)?.name, 80), content: typeof (item as Record<string, unknown>)?.content === "string" ? String((item as Record<string, unknown>).content) : "" })) : [];
    const payload = skillScriptPayload(skill, text(args.script, 200), Array.isArray(args.args) ? args.args.map(String) : [], inputs);
    await ensureJobIndexes(db).catch(() => undefined);
    const jobId = await enqueueJob(db, { ownerId: userId, type: "skill_script", payload });
    return { jobId, status: "queued", note: "Poll get_job_status for the result and output files." };
  }
  if (name === "get_job_status") {
    const job = await getJob(db, userId, text(args.jobId, 64));
    if (!job) throw new Error("Job not found.");
    return { job: { ...job, files: (job.files as { name: string; size: number; contentType: string }[]).map((f) => ({ ...f, download: ctx.origin ? `${ctx.origin}/api/agent/jobs/${text(args.jobId, 64)}/files/${encodeURIComponent(f.name)}` : undefined })) } };
  }

  if (name === "get_wordpress_status") {
    const site = await siteFor(ctx, args, "reports.read");
    const github = await getConnection(db, site);
    const synced = await db.collection("wordpress_content").countDocuments({ organizationId: site.organizationId, websiteDomain: site.domain, status: "publish" });
    return { domain: site.domain, pluginConnected: Boolean(site.pluginConnectedAt), canApplyChanges: wordpressReady(site), lastSyncAt: site.pluginLastSyncAt ?? null, pluginVersion: site.pluginVersion ?? null, syncedPublishedPosts: synced, recommendedMethod: wordpressReady(site) ? "wordpress" : "code", github: github ? { connected: true, repo: github.repo, branch: github.branch } : { connected: false }, canApplyCodeChanges: Boolean(github), missingConnection: wordpressReady(site) || github ? null : "Neither WordPress nor GitHub is connected. Tell the user to open Dashboard > AI agent > Connections and connect the one that matches their site, so approved fixes can be applied without a coding agent." };
  }

  if (name === "get_seo_recommendations") {
    const site = await siteFor(ctx, args, "reports.read");
    const limit = Math.max(1, Math.min(50, Number.isInteger(args.limit) ? Number(args.limit) : 20));
    const filter: Record<string, unknown> = { organizationId: site.organizationId, websiteDomain: site.domain, status: "open" };
    if (["critical", "warning", "notice"].includes(String(args.severity))) filter.severity = args.severity;
    const issues = await db.collection("seo_issues").find(filter, { projection: { _id: 0, ruleId: 1, title: 1, severity: 1, description: 1, recommendation: 1, evidence: 1, pageUrl: 1, lastSeenAt: 1 } }).limit(1000).toArray();
    const order: Record<string, number> = { critical: 0, warning: 1, notice: 2 };
    const groups = new Map<string, { ruleId: string; title: string; severity: string; description?: string; recommendation?: string; urls: string[]; evidence: { url: string; detail: string }[] }>();
    for (const issue of issues) {
      const group = groups.get(issue.ruleId) ?? { ruleId: issue.ruleId as string, title: issue.title as string, severity: issue.severity as string, description: issue.description as string | undefined, recommendation: issue.recommendation as string | undefined, urls: [] as string[], evidence: [] as { url: string; detail: string }[] };
      group.urls.push(issue.pageUrl);
      if (group.evidence.length < 5 && issue.evidence) group.evidence.push({ url: issue.pageUrl, detail: String(issue.evidence).slice(0, 300) });
      groups.set(issue.ruleId, group);
    }
    const wordpress = wordpressReady(site);
    const sorted = [...groups.values()].sort((a, b) => order[a.severity] - order[b.severity] || b.urls.length - a.urls.length);
    if (args.detail !== "brief") sorted.splice(limit);
    if (args.detail === "brief") {
      // Compact form for the in-app agent: what is wrong, where, the postId and current value of example pages, and what to do.
      if (!issues.length) return { domain: site.domain, available: false, note: "No open issues are saved. Start a re-audit from SEO Studio, or the site has no open issues.", recommendedMethod: wordpress ? "wordpress" : "code" };
      const metaKey: Record<string, string> = { meta_title: "title", meta_description: "description", canonical: "canonical", robots: "robots" };
      // Pages that already have a proposal (waiting, approved, applied or verified) are skipped, so repeating "resolve all issues" moves on to the next pages instead of proposing the same ones again.
      const handled = new Map<string, Set<string>>();
      const done = await db.collection("agent_change_proposals").find({ organizationId: site.organizationId, websiteDomain: site.domain, status: { $in: ["proposed", "approved", "pr_open", "applied", "verified"] }, issueRuleId: { $in: sorted.map((group) => group.ruleId) } }, { projection: { issueRuleId: 1, "target.url": 1 } }).limit(5000).toArray();
      for (const row of done) { const key = pageKey(String(row.target?.url ?? "")); if (key) (handled.get(String(row.issueRuleId)) ?? handled.set(String(row.issueRuleId), new Set()).get(String(row.issueRuleId))!).add(key); }
      const todo = new Map(sorted.map((group) => [group.ruleId, [...new Map(group.urls.map((url) => [pageKey(url) || url, url])).entries()].filter(([key]) => !handled.get(group.ruleId)?.has(key)).map(([, url]) => url)]));
      // Issue groups whose pages all have a proposal drop out, so the next batch reaches the next issue.
      const open = sorted.filter((group) => (todo.get(group.ruleId)?.length ?? 0) > 0);
      if (!open.length) return { domain: site.domain, totalOpenIssues: issues.length, groups: groups.size, allHaveProposals: true, recommendedMethod: wordpress ? "wordpress" : "code", note: "Every open issue already has a proposed or applied fix. Approve and apply them, then re-audit." };
      sorted.splice(0, sorted.length, ...open.slice(0, Math.min(limit, 5)));
      // Look at up to 40 open pages per group and show the ones that exist in the WordPress sync first: those can be fixed live.
      const posts = wordpress ? await postsByUrl(db, site, sorted.flatMap((group) => (todo.get(group.ruleId) ?? []).slice(0, 40))) : new Map();
      // A site SEO Studio cannot edit (Shopify, Wix, Squarespace...): the agent gives the new values and this platform's click path instead of proposing changes.
      // The platform the user picked, else the one the latest audit recognised, so the steps fit the actual site.
      const lastAudit = (site as { platform?: unknown }).platform ? null : await db.collection("seo_audits").findOne({ organizationId: site.organizationId, websiteDomain: site.domain, status: "completed" }, { sort: { completedAt: -1 }, projection: { detectedCms: 1 } });
      const platform = platformById((site as { platform?: unknown }).platform) ?? platformForCms((lastAudit?.detectedCms as { name?: string } | undefined)?.name);
      const mode = applyModeFor(platform, { wordpress, github: Boolean(await getConnection(db, site)), script: Boolean(site.snippetInstalledAt) });
      const guideMode = mode === "guide" || mode === "unknown", scriptMode = mode === "script";
      let budget = guideMode ? 5 : 10; // guide replies spell out every value, so fewer pages keep the answer whole. propose_changes takes at most 10 fixes, so never hand the model more pages than it can record.
      const compact = sorted.map((group) => {
        const guide = guideFor(group.ruleId);
        const postLevel = Boolean(guide.kind && (guide.kind in metaKey || ["schema", "content", "heading", "internal_link", "alt_text"].includes(guide.kind)));
        const pending = todo.get(group.ruleId) ?? [];
        const ranked = [...pending.slice(0, 40)].sort((a, b) => Number(posts.has(pageKey(b))) - Number(posts.has(pageKey(a))));
        const examples = ranked.slice(0, Math.min(3, budget)).map((url) => {
          const post = posts.get(pageKey(url));
          const evidence = group.evidence.find((item) => item.url === url)?.detail.slice(0, 90);
          const current = post && guide.kind && metaKey[guide.kind] ? { current: String((post.meta as Record<string, unknown> | undefined)?.[metaKey[guide.kind]] ?? "").slice(0, 160) } : {};
          return { url, ...(post ? { postId: post.wordpressPostId, postTitle: String(post.title ?? "").slice(0, 80), ...current } : {}), ...(evidence ? { evidence } : {}) };
        });
        budget -= examples.length;
        const method = !guide.kind ? "manual" : scriptMode ? (scriptCan(guide.kind) ? "script" : "guide") : guideMode ? "guide" : wordpress && (!postLevel || examples.some((item) => "postId" in item)) ? "wordpress" : "code";
        return { ruleId: group.ruleId, title: group.title, severity: group.severity, pages: group.urls.length, stillToDo: pending.length, kind: guide.kind ?? null, method, fix: (guideMode || (scriptMode && !scriptCan(guide.kind)) ? platformSteps(platform, guide.kind) : wordpress || scriptMode ? guide.wordpress : guide.code).slice(0, guideMode || scriptMode ? 260 : 120), examples };
      });
      const remaining = compact.reduce((sum, group) => sum + Math.max(0, group.stillToDo - group.examples.length), 0);
      return { domain: site.domain, totalOpenIssues: issues.length, groups: groups.size, recommendedMethod: wordpress ? "wordpress" : "code", recommendations: compact, ...(scriptMode ? { applyMode: "script", scriptNote: "The SEO Studio script is installed. For groups marked script, call propose_changes with method script and target.url (alt text: after {src, alt}). Groups marked guide cannot be applied by SEO Studio: give the exact new value and the steps in fix." } : {}), ...(guideMode ? { applyMode: "guide", platform: platform?.label ?? "your platform", guideNote: "SEO Studio cannot edit this site. Do not call propose_changes. For each page give the exact new value and the steps in fix." + (mode === "unknown" ? " Nothing is connected yet: end by saying the user can connect WordPress or GitHub, or install the SEO Studio script, in Connections to have fixes applied after approval." : "") } : {}), ...(remaining > 0 ? { moreAfterThisBatch: remaining, note: `This batch covers up to ${guideMode ? 5 : 10} pages. ${remaining} more pages still need a fix: tell the user to ask "resolve more issues" after approving this batch.` } : {}) };
    }
    const items = sorted.map((group) => {
      const guide = guideFor(group.ruleId);
      return { ruleId: group.ruleId, title: group.title, severity: group.severity, affectedPages: group.urls.length, exampleUrls: group.urls.slice(0, 10), evidence: group.evidence, recommendation: group.recommendation ?? null, suggestedChangeKind: guide.kind ?? null, implementation: { wordpress: guide.wordpress, code: guide.code }, verifyWith: `verify_change with the page url after the fix (expects ${group.ruleId} to disappear)` };
    });
    if (!issues.length) return { domain: site.domain, available: false, note: "No open issues are saved. Run an audit (run_site_audit, needs approval) or the site has no open issues.", recommendedMethod: wordpress ? "wordpress" : "code" };
    return { domain: site.domain, totalOpenIssues: issues.length, groups: groups.size, recommendedMethod: wordpress ? "wordpress" : "code", source: "Latest saved SEO Studio crawl", recommendations: items };
  }

  if (name === "get_resolution_status") {
    const site = await siteFor(ctx, args, "reports.read");
    return await resolutionStatus(db, site);
  }

  if (name === "list_wordpress_content") {
    const site = await siteFor(ctx, args, "reports.read");
    const terms = text(args.query, 200).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, 6);
    const filter: Record<string, unknown> = { organizationId: site.organizationId, websiteDomain: site.domain, status: "publish" };
    if (terms.length) filter.$and = terms.map((term) => ({ $or: [{ url: { $regex: term.replace(/[^a-z0-9]/g, ""), $options: "i" } }, { title: { $regex: term.replace(/[^a-z0-9]/g, ""), $options: "i" } }] }));
    const max = Math.max(1, Math.min(30, Number.isInteger(args.limit) ? Number(args.limit) : 15));
    const [rows, total] = await Promise.all([db.collection("wordpress_content").find(filter, { projection: { _id: 0, wordpressPostId: 1, url: 1, title: 1, postType: 1, meta: 1 } }).limit(max).toArray(), db.collection("wordpress_content").countDocuments({ organizationId: site.organizationId, websiteDomain: site.domain, status: "publish" })]);
    if (!total) return { domain: site.domain, total: 0, items: [], note: "No WordPress content is synced. Tell the user to connect the SEO Studio plugin and run a sync (Dashboard > AI agent > Connections)." };
    return { domain: site.domain, total, shown: rows.length, items: rows.map((row) => ({ postId: row.wordpressPostId, url: row.url, title: String(row.title ?? "").slice(0, 100), type: row.postType, seoTitle: String(row.meta?.title ?? "").slice(0, 120), seoDescription: String(row.meta?.description ?? "").slice(0, 200) })) };
  }
  if (name === "read_wordpress_post") {
    const site = await siteFor(ctx, args, "reports.read");
    if (!wordpressReady(site)) throw new Error("WordPress is not connected. Tell the user to connect the SEO Studio plugin in Dashboard > AI agent > Connections.");
    let postId = Number.isSafeInteger(args.postId) ? Number(args.postId) : 0;
    if (!postId && typeof args.url === "string") { const found = (await postsByUrl(db, site, [args.url])).get(pageKey(args.url)); if (found) postId = Number(found.wordpressPostId); }
    if (!postId) throw new Error("Pass postId or the url of a synced page (see list_wordpress_content).");
    const post = await db.collection("wordpress_content").findOne({ organizationId: site.organizationId, websiteDomain: site.domain, wordpressPostId: postId, status: "publish" }, { projection: { url: 1, title: 1 } });
    if (!post) throw new Error("That post is not in the latest WordPress sync.");
    const current = await wpRequest<{ content?: string }>(site, "GET", "/app/content", undefined, { postId: String(postId) });
    if (typeof current.content !== "string") throw new Error("The post content could not be read.");
    return { postId, url: post.url, title: post.title, ...excerpt(current.content, text(args.around, 200)), note: "Copy find text exactly from these lines (without the line-number prefix). Each find must occur once in the post." };
  }

  if (name === "find_repo_files" || name === "read_repo_file") {
    const site = await siteFor(ctx, args, "content.edit");
    const limit = await consumeRateLimit(db, "agent-repo", userId, 120, 60 * 60_000);
    if (!limit.allowed) throw new Error(`Repository read limit reached. Try again in ${limit.retryAfterSeconds} seconds.`);
    try {
      if (name === "find_repo_files") return await findRepoFiles(db, site, { query: args.query, text: args.text });
      const file = await readRepoFile(db, site, { path: args.path });
      return { path: file.path, repo: file.repo, branch: file.branch, ...excerpt(file.content, text(args.around, 200)) , note: "Copy find text exactly from these lines (without the line-number prefix). Each find must occur once in the file." };
    } catch (error) { throw new Error(error instanceof GithubError ? error.message : "The repository could not be read."); }
  }

  if (name === "propose_change") {
    const site = await siteFor(ctx, args, "content.edit");
    const limit = await consumeRateLimit(db, "agent-propose", userId, 60, 60 * 60_000);
    if (!limit.allowed) throw new Error(`Proposal limit reached. Try again in ${limit.retryAfterSeconds} seconds.`);
    const proposal = await createProposal(db, site, userId, ctx.origin ? "mcp" : "agent", args);
    return { proposal: { proposalId: proposal.proposalId, status: proposal.status, kind: proposal.kind, method: proposal.method }, ...(await codeAccessNote(db, site, proposal.method)), approvalRequired: true, reviewUrl: ctx.origin ? `${ctx.origin}/dashboard/agent?tab=changes&domain=${encodeURIComponent(site.domain)}` : undefined, note: "Nothing has been changed. The user must approve this in SEO Studio." };
  }
  if (name === "propose_changes") {
    const site = await siteFor(ctx, args, "content.edit");
    const changes = Array.isArray(args.changes) ? args.changes.slice(0, 10) : [];
    if (!changes.length) throw new Error("Pass 1-10 changes.");
    const limit = await consumeRateLimit(db, "agent-propose", userId, 60, 60 * 60_000);
    if (!limit.allowed) throw new Error(`Proposal limit reached. Try again in ${limit.retryAfterSeconds} seconds.`);
    const results: Record<string, unknown>[] = [];
    for (const change of changes) {
      try {
        const proposal = await createProposal(db, site, userId, ctx.origin ? "mcp" : "agent", { ...(change as Record<string, unknown>) });
        results.push({ ok: true, proposalId: proposal.proposalId, kind: proposal.kind, method: proposal.method, url: (proposal.target as { url?: string } | undefined)?.url });
      } catch (error) { results.push({ ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "Could not record this change." }); }
    }
    const codeNote = results.some((r) => r.method === "code") ? await codeAccessNote(db, site, "code") : {};
    return { recorded: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results, approvalRequired: true, reviewUrl: ctx.origin ? `${ctx.origin}/dashboard/agent?tab=changes&domain=${encodeURIComponent(site.domain)}` : undefined, note: "Nothing is applied. The user approves each change in SEO Studio.", ...codeNote };
  }
  if (name === "list_change_proposals") {
    const site = await siteFor(ctx, args, "reports.read");
    return { domain: site.domain, proposals: await listProposals(db, site, typeof args.status === "string" ? args.status : undefined) };
  }
  if (name === "get_change_proposal") {
    const site = await siteFor(ctx, args, "reports.read");
    const proposal = await getProposal(db, site, text(args.proposalId, 64));
    if (!proposal) throw new Error("Change not found.");
    return { proposal, mayImplement: proposal.method === "code" && ["approved", "pr_open"].includes(String(proposal.status)) };
  }
  if (name === "record_pull_request") {
    const site = await siteFor(ctx, args, "content.edit");
    await recordPullRequest(db, site, text(args.proposalId, 64), userId, args.url);
    return { recorded: true, status: "pr_open" };
  }
  if (name === "verify_change") {
    const site = await siteFor(ctx, args, "reports.read");
    const limit = await consumeRateLimit(db, "agent-verify", `${String(site.organizationId)}:${site.domain}`, 30, 60 * 60_000);
    if (!limit.allowed) throw new Error(`Verification limit reached. Try again in ${limit.retryAfterSeconds} seconds.`);
    const proposalId = text(args.proposalId, 64);
    if (!proposalId) {
      const url = normalizeUrl(args.url) ?? `https://${site.domain}/`;
      const result = await verifyLivePage(site.domain, url, {});
      if (!result.ok) throw new Error(result.error);
      return { url: result.url, checkedAt: result.checkedAt, facts: result.facts, issues: result.issues, ai: result.ai };
    }
    const proposal = await getProposalDoc(db, site, proposalId);
    if (!proposal) throw new Error("Change not found.");
    if (!["applied", "pr_open", "verified"].includes(proposal.status)) throw new Error("Only an applied change, or one with an open pull request, can be verified.");
    const url = normalizeUrl(args.url) ?? normalizeUrl(proposal.target?.url);
    if (!url || !hostMatches(url, site.domain)) throw new Error("Pass the live page url to check.");
    const expectation = { kind: proposal.kind, value: proposal.kind === "content" || proposal.kind === "heading" || proposal.kind === "internal_link" || proposal.kind === "alt_text" ? undefined : proposal.after, ruleId: proposal.issueRuleId };
    const result = proposal.method === "script" ? await verifyScriptPage(db, site, url, expectation) : await verifyLivePage(site.domain, url, expectation);
    if (!result.ok) throw new Error(result.error);
    const stored = await recordVerification(db, site, proposalId, userId, { passed: result.passed, url: result.url, checks: result.checks });
    return { proposalId, passed: result.passed, checks: result.checks, checkedAt: result.checkedAt, status: result.passed ? "verified" : proposal.status, verification: stored };
  }

  if (name === "run_site_tests") {
    if (!workerConfigured()) { console.warn("Worker unavailable: WORKER_SECRET is not set."); throw new Error("Browser tests are temporarily unavailable. Please try again later."); }
    const site = await siteFor(ctx, args, "audit.run");
    if (!site.verifiedAt) throw new Error("Verify website ownership in SEO Studio before running tests.");
    const limit = await consumeRateLimit(db, "agent-site-tests", `${String(site.organizationId)}:${site.domain}`, 20, 60 * 60_000);
    if (!limit.allowed) throw new Error(`Test limit reached. Try again in ${limit.retryAfterSeconds} seconds.`);
    const url = normalizeUrl(args.url) ?? `https://${site.domain}/`;
    if (!hostMatches(url, site.domain)) throw new Error("The URL must be a page on this website.");
    const suites = (Array.isArray(args.suites) && args.suites.length ? args.suites : [...SITE_TEST_SUITES]).filter((s): s is SiteTestSuite => (SITE_TEST_SUITES as readonly string[]).includes(String(s)));
    if (!suites.length) throw new Error("Choose at least one valid suite.");
    const previous = suites.includes("regression") ? await db.collection("agent_jobs").findOne({ organizationId: site.organizationId, websiteDomain: site.domain, type: "site_test", status: "succeeded", "payload.url": url }, { sort: { completedAt: -1 }, projection: { "result.snapshot": 1 } }) : null;
    await ensureJobIndexes(db).catch(() => undefined);
    const jobId = await enqueueJob(db, { ownerId: userId, organizationId: site.organizationId, websiteDomain: site.domain, type: "site_test", payload: siteTestPayload(url, suites, previous?.result?.snapshot) });
    return { jobId, status: "queued", url, suites, baseline: Boolean(previous?.result?.snapshot), note: "Poll get_job_status for results." };
  }
  throw new Error("Unknown tool.");
}
