/**
 * "Resolve all": tracks open SEO issues against the fixes proposed for them, approves and applies fixes in
 * bulk (only called from signed-in dashboard routes), verifies each page afterwards, and compares the issues
 * before and after a fresh audit. An issue counts as resolved only when a later crawl no longer finds it.
 */
import { randomUUID } from "node:crypto";
import type { Db, Document } from "mongodb";
import { guideFor } from "./guides";
import { applyProposal, approveProposal, getProposalDoc, recordVerification, syncPullRequests, type Site } from "./proposals";
import { getConnection } from "./github";
import { verifyLivePage, hostMatches } from "./verify";
import { verifyScriptPage } from "./verify-script";
import { wordpressReady } from "./wordpress";

const RUNS = "agent_resolution_runs";
const PROPOSALS = "agent_change_proposals";
export const MAX_BULK = 50;
const scope = (site: Site) => ({ organizationId: site.organizationId, websiteDomain: site.domain });

export type FixState = "none" | "proposed" | "approved" | "pr_open" | "applied" | "verified" | "failed";
const RANK: Record<FixState, number> = { none: -1, failed: 0, proposed: 1, approved: 2, pr_open: 3, applied: 4, verified: 5 };
export type RuleRow = { ruleId: string; title: string; severity: string; pages: number };

export async function openIssuesByRule(db: Db, site: Site): Promise<RuleRow[]> {
  const rows = await db.collection("seo_issues").aggregate([
    { $match: { ...scope(site), status: "open" } },
    { $group: { _id: "$ruleId", title: { $first: "$title" }, severity: { $first: "$severity" }, pages: { $sum: 1 } } },
  ]).toArray();
  const order: Record<string, number> = { critical: 0, warning: 1, notice: 2 };
  return rows.map((row) => ({ ruleId: String(row._id), title: String(row.title ?? row._id), severity: String(row.severity ?? "notice"), pages: Number(row.pages) }))
    .sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3) || b.pages - a.pages);
}

export type RunResult = { openBefore: number; openAfter: number; resolvedIssues: number; resolved: { ruleId: string; title: string; before: number; after: number }[]; stillOpen: RuleRow[]; newIssues: RuleRow[] };

/** Compares the open issues recorded when the re-audit started with the open issues after it finished. */
export function compareRuns(before: RuleRow[], after: RuleRow[]): RunResult {
  const now = new Map(after.map((row) => [row.ruleId, row]));
  const was = new Map(before.map((row) => [row.ruleId, row]));
  const resolved = before.flatMap((row) => { const left = now.get(row.ruleId)?.pages ?? 0; return left < row.pages ? [{ ruleId: row.ruleId, title: row.title, before: row.pages, after: left }] : []; });
  return {
    openBefore: before.reduce((sum, row) => sum + row.pages, 0),
    openAfter: after.reduce((sum, row) => sum + row.pages, 0),
    resolvedIssues: resolved.reduce((sum, row) => sum + (row.before - row.after), 0),
    resolved,
    stillOpen: after.filter((row) => was.has(row.ruleId)),
    newIssues: after.filter((row) => !was.has(row.ruleId)),
  };
}

/** Records the open issues at the moment a re-audit is queued. Calling it twice for the same audit keeps the first snapshot. */
export async function startRun(db: Db, site: Site, userId: string, queued: { auditId: string; jobId: string }) {
  const existing = await db.collection(RUNS).findOne({ ...scope(site), auditId: queued.auditId });
  if (existing) return existing.runId as string;
  const runId = randomUUID();
  await db.collection(RUNS).insertOne({ runId, ...scope(site), ownerId: userId, auditId: queued.auditId, jobId: queued.jobId, phase: "running", openBefore: await openIssuesByRule(db, site), startedAt: new Date() });
  return runId;
}

async function settleRun(db: Db, site: Site) {
  const run = await db.collection(RUNS).findOne({ ...scope(site), phase: "running" }, { sort: { startedAt: -1 } });
  if (!run) return;
  const audit = await db.collection("seo_audits").findOne({ ...scope(site), auditId: run.auditId }, { projection: { status: 1, error: 1 } });
  if (audit?.status === "completed") await db.collection(RUNS).updateOne({ runId: run.runId, phase: "running" }, { $set: { phase: "completed", completedAt: new Date(), result: compareRuns(run.openBefore as RuleRow[], await openIssuesByRule(db, site)) } });
  else if (audit?.status === "failed") await db.collection(RUNS).updateOne({ runId: run.runId, phase: "running" }, { $set: { phase: "failed", completedAt: new Date(), error: String(audit.error ?? "The audit failed.").slice(0, 300) } });
}

export async function resolutionStatus(db: Db, site: Site) {
  await settleRun(db, site);
  await syncPullRequests(db, site, String(site.ownerId ?? "system")).catch(() => 0);
  const rules = await openIssuesByRule(db, site);
  const proposals = await db.collection(PROPOSALS).find({ ...scope(site), status: { $nin: ["rejected", "rolled_back"] } }, { projection: { proposalId: 1, issueRuleId: 1, status: 1, method: 1 } }).limit(500).toArray();
  const best = new Map<string, FixState>();
  const counts: Record<string, number> = { proposed: 0, approved: 0, pr_open: 0, applied: 0, verified: 0, failed: 0 };
  for (const proposal of proposals) {
    const state = String(proposal.status) as FixState;
    if (state in counts) counts[state] += 1;
    const rule = typeof proposal.issueRuleId === "string" ? proposal.issueRuleId : "";
    if (rule && RANK[state] !== undefined && RANK[state] > RANK[best.get(rule) ?? "none"]) best.set(rule, state);
  }
  const lastRun = await db.collection(RUNS).findOne({ ...scope(site) }, { sort: { startedAt: -1 }, projection: { _id: 0, ownerId: 0, organizationId: 0 } });
  return {
    domain: site.domain,
    openIssues: rules.reduce((sum, row) => sum + row.pages, 0),
    wordpressConnected: wordpressReady(site),
    githubConnected: Boolean(await getConnection(db, site)),
    scriptConnected: Boolean(site.snippetInstalledAt),
    rules: rules.map((row) => {
      const fix = best.get(row.ruleId) ?? "none";
      return { ...row, fix, automatable: Boolean(guideFor(row.ruleId).kind), note: fix === "none" ? (guideFor(row.ruleId).kind ? "No fix proposed yet." : "Needs a manual fix: no automatic change exists for this rule.") : undefined };
    }),
    proposals: counts,
    lastRun,
    note: "An issue is resolved only when a new audit no longer finds it. Start a re-audit after fixes are applied.",
  };
}

const cleanIds = (ids: unknown) => (Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 64))].slice(0, MAX_BULK) : []);
export type BulkResult = { id: string; ok: boolean; error?: string; verified?: boolean; pullRequestUrl?: string };

export async function approveMany(db: Db, site: Site, ids: unknown, userId: string): Promise<BulkResult[]> {
  const out: BulkResult[] = [];
  for (const id of cleanIds(ids)) {
    try { await approveProposal(db, site, id, userId); out.push({ id, ok: true }); }
    catch (error) { out.push({ id, ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "Could not approve." }); }
  }
  return out;
}

/**
 * Applies approved changes one by one (a failure never stops the rest). WordPress changes go live and each live page is checked;
 * code changes open a pull request, which is only live once the user merges it.
 */
export async function applyMany(db: Db, site: Site, ids: unknown, userId: string, check: typeof verifyLivePage = verifyLivePage): Promise<BulkResult[]> {
  let list = cleanIds(ids);
  if (!list.length) list = (await db.collection(PROPOSALS).find({ ...scope(site), status: "approved", $or: [{ method: "wordpress" }, { method: "script" }, { codeVia: "github" }] }, { projection: { proposalId: 1 } }).limit(MAX_BULK).toArray()).map((row) => String(row.proposalId));
  const out: BulkResult[] = [];
  for (const id of list) {
    let applied: { applied?: boolean; pullRequestUrl?: string };
    try { applied = await applyProposal(db, site, id, userId); }
    catch (error) { out.push({ id, ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "Could not apply." }); continue; }
    if (applied.pullRequestUrl) { out.push({ id, ok: true, pullRequestUrl: applied.pullRequestUrl }); continue; }
    out.push({ id, ok: true, verified: await verifyOne(db, site, id, userId, check) });
  }
  return out;
}

async function verifyOne(db: Db, site: Site, id: string, userId: string, check: typeof verifyLivePage) {
  try {
    const doc: Document | null = await getProposalDoc(db, site, id);
    const url = typeof doc?.target?.url === "string" ? doc.target.url : "";
    if (!doc || !url || !hostMatches(url, site.domain)) return false;
    const plain = ["content", "heading", "internal_link", "alt_text"].includes(String(doc.kind));
    const expectation = { kind: doc.kind, value: plain ? undefined : doc.after, ruleId: doc.issueRuleId };
    const result = doc.method === "script" ? await verifyScriptPage(db, site, url, expectation) : await check(site.domain, url, expectation);
    if (!result.ok) return false;
    await recordVerification(db, site, id, userId, { passed: result.passed, url: result.url, checks: result.checks });
    return result.passed;
  } catch { return false; }
}
