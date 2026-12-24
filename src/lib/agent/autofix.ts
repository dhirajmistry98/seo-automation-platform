/**
 * Auto-fix: after the site owner opts in, the agent reads the saved audit, proposes fixes, SEO Studio approves and applies
 * the safe ones, and every live page is checked afterwards. It uses the same proposal, approval and verification code as the
 * dashboard, so everything is recorded, shown under Changes and (for WordPress) can be rolled back.
 * Code changes go through GitHub as pull requests. Nothing is ever merged or pushed to the default branch.
 */
import type { Db, Document } from "mongodb";
import { runAgent, type AgentEvent } from "./runner";
import { runTool } from "@/lib/mcp/core-tools";
import { applyMany, approveMany, type BulkResult } from "./resolution";
import { getProposalDoc, type Site } from "./proposals";
import { getConnection } from "./github";
import { wordpressReady } from "./wordpress";
import { MODEL_TIERS, tierFor } from "./model";
import type { verifyLivePage } from "./verify";
import type { LanguageModel } from "ai";

export const AUTOFIX_ACK_VERSION = 1;
const RUNS = "agent_autofix_runs";
const BATCH_MESSAGE = "Resolve all my open SEO issues.";
const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** The few changes that could take a site out of Google or send visitors elsewhere are never applied without a person. */
export function isSafeToAutoApply(doc: Document, domain: string): { ok: true } | { ok: false; reason: string } {
  const kind = String(doc.kind);
  const after = doc.after;
  if ((kind === "meta_title" || kind === "meta_description") && (typeof after !== "string" || !after.trim() || after.length > 320)) return { ok: false, reason: "The new text is empty or too long." };
  if (kind === "robots" && typeof after === "string" && /noindex|nofollow/i.test(after)) return { ok: false, reason: "Adding noindex/nofollow can remove pages from Google." };
  if (kind === "robots_txt" && typeof after === "string" && /^\s*disallow:\s*\/\s*$/im.test(after)) return { ok: false, reason: "This robots.txt blocks the whole site." };
  if (kind === "sitemap" && after === false) return { ok: false, reason: "Turning the sitemap off needs a person." };
  if (kind === "redirect") {
    const redirect = after as { source?: string; target?: string } | undefined;
    try {
      const target = new URL(String(redirect?.target));
      if (bare(target.hostname) !== bare(domain)) return { ok: false, reason: "The redirect leaves the website." };
      if (target.pathname.replace(/\/+$/, "") === String(redirect?.source ?? "").replace(/\/+$/, "")) return { ok: false, reason: "The redirect points to itself." };
    } catch { return { ok: false, reason: "The redirect target is not a valid address." }; }
  }
  return { ok: true };
}

export type AutoFixRun = { runId?: string; startedAt: Date; finishedAt: Date; model: string; proposed: number; applied: number; verified: number; pullRequests: number; failed: number; heldForPerson: { url?: string; reason: string }[]; note: string };

export async function autoFixReady(db: Db, site: Site) {
  const github = Boolean(await getConnection(db, site));
  return { wordpress: wordpressReady(site), github, script: Boolean(site.snippetInstalledAt), canApply: wordpressReady(site) || github || Boolean(site.snippetInstalledAt) };
}

export async function autoFixStatus(db: Db, site: Site) {
  const last = await db.collection(RUNS).findOne({ organizationId: site.organizationId, websiteDomain: site.domain }, { sort: { startedAt: -1 }, projection: { _id: 0, organizationId: 0 } });
  const config = (site.autoFix ?? {}) as { enabled?: boolean; enabledAt?: Date };
  return { enabled: config.enabled === true, enabledAt: config.enabledAt ?? null, connections: await autoFixReady(db, site), lastRun: last };
}

export async function setAutoFix(db: Db, site: Site, userId: string, enabled: boolean) {
  const now = new Date();
  if (enabled) await db.collection("websites").updateOne({ _id: site._id as never }, { $set: { autoFix: { enabled: true, enabledBy: userId, enabledAt: now, ackVersion: AUTOFIX_ACK_VERSION, nextRunAt: now } } });
  else await db.collection("websites").updateOne({ _id: site._id as never }, { $set: { "autoFix.enabled": false, "autoFix.disabledAt": now } });
  await db.collection("audit_logs").insertOne({ ownerId: site.ownerId, userId, actorId: userId, organizationId: site.organizationId, websiteDomain: site.domain, action: enabled ? "seo.autofix.enabled" : "seo.autofix.disabled", createdAt: now });
}

/** One batch for one website (up to 10 pages). Call again until `remaining` is 0. */
export async function runAutoFix(db: Db, site: Site, options: { userId?: string; languageModel?: LanguageModel; check?: typeof verifyLivePage } = {}): Promise<AutoFixRun> {
  const startedAt = new Date();
  const userId = options.userId ?? String(site.ownerId ?? "");
  const finish = async (run: Omit<AutoFixRun, "startedAt" | "finishedAt">) => {
    const full: AutoFixRun = { ...run, startedAt, finishedAt: new Date() };
    await db.collection(RUNS).insertOne({ organizationId: site.organizationId, websiteDomain: site.domain, ...full });
    return full;
  };
  const empty = { model: "none", proposed: 0, applied: 0, verified: 0, pullRequests: 0, failed: 0, heldForPerson: [] as { url?: string; reason: string }[] };
  if (!userId) return finish({ ...empty, note: "This website has no owner account to act for." });
  const ready = await autoFixReady(db, site);
  if (!ready.canApply) return finish({ ...empty, note: "Connect WordPress or GitHub first: without a connection SEO Studio cannot change the site." });

  // Look at the work first, so a quiet site costs no model call and the model tier matches the work.
  const recs = (await runTool(db, userId, ["seo:read", "seo:research", "seo:write"], "get_seo_recommendations", { domain: site.domain, detail: "brief" }, {})) as { recommendations?: { kind: string | null; method: string; examples?: unknown[] }[]; available?: boolean; allHaveProposals?: boolean };
  const groups = (recs.recommendations ?? []).filter((group) => group.method !== "manual" && (group.examples?.length ?? 0) > 0);
  if (!groups.length) return finish({ ...empty, note: recs.allHaveProposals ? "Every open issue already has a fix. Waiting for the next audit." : "No open issues that can be fixed automatically." });
  const tier = tierFor({ bodyEdits: groups.some((group) => ["heading", "content", "internal_link", "alt_text"].includes(String(group.kind))), code: groups.some((group) => group.method === "code") });

  const proposalIds: string[] = [];
  const held: { url?: string; reason: string }[] = [];
  let failed = 0;
  const emit = (event: AgentEvent) => {
    if (event.type === "proposals") proposalIds.push(...event.items.map((item) => item.proposalId));
    if (event.type === "rejected") { failed += event.items.length; held.push(...event.items.slice(0, 5).map((item) => ({ url: item.url, reason: item.error }))); }
  };
  try { await runAgent({ db, userId, domain: site.domain, message: BATCH_MESSAGE, history: [], model: MODEL_TIERS[tier], languageModel: options.languageModel, emit }); }
  catch (error) { return finish({ ...empty, model: MODEL_TIERS[tier], note: `The agent could not finish this batch: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}. It will try again.` }); }

  // Approve only the changes that pass the safety check; the rest wait for a person in Changes.
  const safe: string[] = [];
  for (const id of [...new Set(proposalIds)]) {
    const doc = await getProposalDoc(db, site, id);
    if (!doc) continue;
    const verdict = isSafeToAutoApply(doc, site.domain);
    if (verdict.ok) safe.push(id); else held.push({ url: doc.target?.url, reason: verdict.reason });
  }
  const approved = await approveMany(db, site, safe, userId);
  const results: BulkResult[] = await applyMany(db, site, approved.filter((item) => item.ok).map((item) => item.id), userId, options.check);
  const applied = results.filter((item) => item.ok);
  const run = { model: MODEL_TIERS[tier], proposed: new Set(proposalIds).size, applied: applied.length, verified: applied.filter((item) => item.verified).length, pullRequests: applied.filter((item) => item.pullRequestUrl).length, failed: failed + results.filter((item) => !item.ok).length + approved.filter((item) => !item.ok).length, heldForPerson: held.slice(0, 10) };
  return finish({ ...run, note: `${run.applied} fixed (${run.verified} verified live${run.pullRequests ? `, ${run.pullRequests} pull request(s) waiting for you to merge` : ""}).${held.length ? ` ${held.length} held for you in Changes.` : ""}` });
}
