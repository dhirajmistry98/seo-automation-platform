/**
 * Change proposals: every website change is recorded here first, shown to the user as a before/after preview,
 * and only applied after the signed-in user approves it. The agent and MCP clients can create proposals but
 * have no way to approve, reject or apply them.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Db, Document } from "mongodb";
import { codeInstructions, isChangeKind, type ChangeKind } from "./guides";
import { transitionFilter, agentChangeProposal as machine } from "@/lib/state-machines";
import { wpRequest, wordpressReady, WordPressError, type WpSite } from "./wordpress";

export type Site = Document & WpSite & { organizationId?: unknown; ownerId?: string };
export type Edit = { find: string; replace: string };
export type ProposalInput = { method: "wordpress" | "code"; kind: ChangeKind; target: { url?: string; postId?: number; file?: string }; after?: unknown; edits?: Edit[]; rationale: string; issueRuleId?: string; evidence?: string };

const COLLECTION = "agent_change_proposals";
const META_FIELD: Partial<Record<ChangeKind, string>> = { meta_title: "title", meta_description: "description", canonical: "canonical", robots: "robots", schema: "schema" };
const EDIT_KINDS: readonly ChangeKind[] = ["content", "heading", "internal_link", "alt_text"];
const LIMITS = { value: 20_000, content: 400_000, edits: 20, editText: 20_000 };
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const scope = (site: Site) => ({ organizationId: site.organizationId, websiteDomain: site.domain });
const strip = (doc: Document | null) => { if (!doc) return null; const { _id, organizationId, ownerId, ...rest } = doc; void _id; void organizationId; void ownerId; return rest; };

/** Applies exact find/replace edits. Every `find` must match exactly once, so a stale or ambiguous edit fails loudly. */
export function applyEdits(content: string, edits: Edit[]): string {
  let out = content;
  for (const edit of edits) {
    if (!edit.find) throw new Error("Each edit needs non-empty text to find.");
    const first = out.indexOf(edit.find);
    if (first < 0) throw new Error(`Text to replace was not found in the current content: "${edit.find.slice(0, 60)}".`);
    if (out.indexOf(edit.find, first + edit.find.length) >= 0) throw new Error(`Text to replace appears more than once: "${edit.find.slice(0, 60)}". Include more surrounding text.`);
    out = out.slice(0, first) + edit.replace + out.slice(first + edit.find.length);
  }
  return out;
}

function cleanEdits(value: unknown): Edit[] {
  if (!Array.isArray(value) || !value.length || value.length > LIMITS.edits) throw new Error(`Pass 1-${LIMITS.edits} edits.`);
  return value.map((item) => {
    const edit = item as Partial<Edit>;
    if (typeof edit?.find !== "string" || typeof edit?.replace !== "string" || edit.find.length > LIMITS.editText || edit.replace.length > LIMITS.editText) throw new Error("Each edit needs text to find and its replacement.");
    return { find: edit.find, replace: edit.replace };
  });
}

/** Lower-cased host without www plus the path without a trailing slash: the same page however the link was written. */
export function pageKey(url: string) {
  try { const u = new URL(url); return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "") || "/"}`; } catch { return ""; }
}

/** Synced published WordPress posts for these page URLs, keyed by pageKey, so a fix can be aimed at a page without a post id. */
export async function postsByUrl(db: Db, site: Site, urls: string[]) {
  const candidates = new Set<string>();
  for (const raw of urls) {
    try {
      const u = new URL(raw); const path = u.pathname.replace(/\/+$/, "");
      const bare = u.hostname.replace(/^www\./, "");
      for (const protocol of ["https:", "http:"]) for (const host of [u.hostname, bare, `www.${bare}`]) for (const tail of [path, `${path}/`]) candidates.add(`${protocol}//${host}${tail}`);
    } catch { /* not a URL */ }
  }
  const out = new Map<string, Document>();
  if (!candidates.size) return out;
  const rows = await db.collection("wordpress_content").find({ ...scope(site), status: "publish", url: { $in: [...candidates].slice(0, 1500) } }, { projection: { wordpressPostId: 1, url: 1, title: 1, meta: 1, postType: 1 } }).limit(200).toArray();
  for (const row of rows) out.set(pageKey(String(row.url)), row);
  return out;
}

export async function createProposal(db: Db, site: Site, userId: string, source: "agent" | "mcp", raw: Record<string, unknown>) {
  const kind = raw.kind;
  if (!isChangeKind(kind)) throw new Error("Unsupported change kind.");
  const method = raw.method === "wordpress" ? "wordpress" : raw.method === "code" ? "code" : null;
  if (!method) throw new Error("method must be wordpress or code.");
  const rationale = typeof raw.rationale === "string" ? raw.rationale.trim().slice(0, 1000) : "";
  if (rationale.length < 10) throw new Error("Explain why this change is needed (at least 10 characters), citing the evidence.");
  const targetRaw = (raw.target && typeof raw.target === "object" ? raw.target : {}) as Record<string, unknown>;
  const target = { url: typeof targetRaw.url === "string" ? targetRaw.url.slice(0, 2048) : undefined, postId: Number.isSafeInteger(targetRaw.postId) ? Number(targetRaw.postId) : undefined, file: typeof targetRaw.file === "string" ? targetRaw.file.slice(0, 300) : undefined };
  let after = raw.after;
  if (typeof after === "string" && after.length > LIMITS.value) throw new Error("The new value is too long.");
  let before: unknown = null;
  let edits: Edit[] | undefined;
  let afterContent: string | undefined;
  let beforeHash: string | undefined;

  if (method === "wordpress") {
    if (!wordpressReady(site)) throw new Error("This website has no connected WordPress plugin. Use method code, or connect the plugin first.");
    const needsPost = kind in META_FIELD || EDIT_KINDS.includes(kind);
    if (needsPost) {
      if (!target.postId && target.url) { const found = (await postsByUrl(db, site, [target.url])).get(pageKey(target.url)); if (found) { target.postId = Number(found.wordpressPostId); target.url = String(found.url); } }
      if (!target.postId) throw new Error("This page is not in the synced WordPress content. Pass target.postId, or use method code.");
      const post = await db.collection("wordpress_content").findOne({ ...scope(site), wordpressPostId: target.postId, status: "publish" });
      if (!post) throw new Error("Choose a published post from the latest WordPress sync.");
      target.url ||= typeof post.url === "string" ? post.url : undefined;
      if (kind in META_FIELD) {
        if (typeof after !== "string") throw new Error("after must be text for this change.");
        before = (post.meta as Record<string, unknown> | undefined)?.[META_FIELD[kind]!] ?? "";
        if (kind === "schema") { try { JSON.parse(after as string); } catch { throw new Error("Schema must be valid JSON."); } }
      } else {
        edits = cleanEdits(raw.edits);
        const current = await wpRequest<{ content?: string }>(site, "GET", "/app/content", undefined, { postId: String(target.postId) });
        if (typeof current.content !== "string" || current.content.length > LIMITS.content) throw new Error("The current post content could not be read.");
        afterContent = applyEdits(current.content, edits);
        before = current.content; after = afterContent; beforeHash = sha(current.content);
      }
    } else if (kind === "redirect") {
      const a = after as { source?: unknown; target?: unknown; status?: unknown } | undefined;
      if (typeof a?.source !== "string" || typeof a?.target !== "string" || !a.source.startsWith("/") || !/^https?:\/\//i.test(a.target)) throw new Error("after must be { source: '/old-path', target: 'https://…', status: 301 }.");
      after = { source: a.source.slice(0, 500), target: a.target.slice(0, 2048), status: [301, 302, 307, 308].includes(Number(a.status)) ? Number(a.status) : 301 };
    } else if (kind === "robots_txt") {
      if (typeof after !== "string" || !after.trim()) throw new Error("after must be the complete robots.txt text.");
    } else if (kind === "sitemap") {
      if (typeof after !== "boolean") throw new Error("after must be true (enable) or false (disable).");
    }
  } else {
    before = typeof raw.before === "string" ? raw.before.slice(0, LIMITS.value) : null;
    if (after === undefined && !raw.edits) throw new Error("Pass the intended new value in after.");
    if (raw.edits) edits = cleanEdits(raw.edits);
  }

  const now = new Date();
  const doc = {
    proposalId: randomUUID(), ...scope(site), organizationId: site.organizationId, ownerId: userId, createdBy: userId, source,
    method, kind, target, before, after: afterContent ?? after, edits, beforeHash, rationale, issueRuleId: typeof raw.issueRuleId === "string" ? raw.issueRuleId.slice(0, 80) : undefined,
    evidence: typeof raw.evidence === "string" ? raw.evidence.slice(0, 1000) : undefined,
    instructions: method === "code" ? codeInstructions(kind, target, edits ? edits : after, rationale) : undefined,
    status: "proposed", history: [{ status: "proposed", at: now, by: userId }], createdAt: now, updatedAt: now,
  };
  await db.collection(COLLECTION).insertOne(doc);
  await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, organizationId: site.organizationId, websiteDomain: site.domain, action: "seo.change.proposed", proposalId: doc.proposalId, kind, method, createdAt: now });
  return strip(doc)!;
}

export async function listProposals(db: Db, site: Site, status?: string) {
  const rows = await db.collection(COLLECTION).find({ ...scope(site), ...(status ? { status } : {}) }, { projection: { before: 0, after: 0, edits: 0 } }).sort({ createdAt: -1 }).limit(100).toArray();
  return rows.map(strip);
}

export async function getProposalDoc(db: Db, site: Site, proposalId: string) {
  return typeof proposalId === "string" && proposalId.length <= 64 ? db.collection(COLLECTION).findOne({ ...scope(site), proposalId }) : null;
}
export async function getProposal(db: Db, site: Site, proposalId: string) { return strip(await getProposalDoc(db, site, proposalId)); }

type Next = "approved" | "rejected" | "applied" | "pr_open" | "failed" | "verified" | "rolled_back";
async function move(db: Db, site: Site, proposalId: string, to: Next, userId: string, extra: Document = {}) {
  const now = new Date();
  const res = await db.collection(COLLECTION).updateOne({ ...scope(site), proposalId, ...transitionFilter(machine, to) }, { $set: { status: to, updatedAt: now, ...extra }, $push: { history: { status: to, at: now, by: userId } } as never });
  if (!res.matchedCount) throw new Error(`This change cannot move to "${to}" from its current state.`);
  await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, organizationId: site.organizationId, websiteDomain: site.domain, action: `seo.change.${to}`, proposalId, createdAt: now });
}

/** Called only from the signed-in dashboard routes. */
export const approveProposal = (db: Db, site: Site, id: string, userId: string) => move(db, site, id, "approved", userId, { approvedBy: userId, approvedAt: new Date() });
export const rejectProposal = (db: Db, site: Site, id: string, userId: string) => move(db, site, id, "rejected", userId);

export async function recordPullRequest(db: Db, site: Site, id: string, userId: string, url: unknown) {
  let parsed: URL;
  try { parsed = new URL(String(url)); } catch { throw new Error("Pass the pull request URL."); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || !/^\/[^/]+\/[^/]+\/pull\/\d+/.test(parsed.pathname) || !/^(www\.)?(github\.com|gitlab\.com|bitbucket\.org)$/.test(parsed.hostname)) throw new Error("Pass a https pull request URL on GitHub, GitLab or Bitbucket.");
  const doc = await getProposalDoc(db, site, id);
  if (!doc) throw new Error("Change not found.");
  if (doc.method !== "code") throw new Error("Pull requests apply to code changes only.");
  await move(db, site, id, "pr_open", userId, { pullRequestUrl: parsed.href });
}

export async function recordVerification(db: Db, site: Site, id: string, userId: string, verification: Document & { passed: boolean }) {
  const doc = await getProposalDoc(db, site, id);
  if (!doc) throw new Error("Change not found.");
  const stored = { ...verification, at: new Date() };
  if (verification.passed && ["applied", "pr_open"].includes(doc.status)) await move(db, site, id, "verified", userId, { verification: stored });
  else await db.collection(COLLECTION).updateOne({ ...scope(site), proposalId: id }, { $set: { verification: stored, updatedAt: new Date() } });
  return stored;
}

function metaPayload(doc: Document) { return { [META_FIELD[doc.kind as ChangeKind]!]: doc.after as string }; }

async function syncCache(db: Db, site: Site, doc: Document, fields: Record<string, unknown>, userId: string, action: string) {
  const now = new Date();
  if (doc.target?.postId && Object.keys(fields).length) await db.collection("wordpress_content").updateOne({ ...scope(site), wordpressPostId: doc.target.postId }, { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`meta.${k}`, v])) });
  await db.collection("wordpress_sync_history").insertOne({ ownerId: site.ownerId, organizationId: site.organizationId, websiteDomain: site.domain, wordpressPostId: doc.target?.postId, source: "seo_studio_agent", action, proposalId: doc.proposalId, actorId: userId, createdAt: now });
}

/** Applies an approved WordPress proposal. Code proposals are applied by a coding agent, not here. */
export async function applyProposal(db: Db, site: Site, id: string, userId: string) {
  const doc = await getProposalDoc(db, site, id);
  if (!doc) throw new Error("Change not found.");
  if (doc.method !== "wordpress") throw new Error("Code changes are applied by a coding agent and a pull request.");
  if (doc.status !== "approved") throw new Error("Approve this change before applying it.");
  const kind = doc.kind as ChangeKind;
  try {
    let wordpress: Document = {};
    if (kind in META_FIELD) {
      const res = await wpRequest<{ fields?: Record<string, string>; before?: Record<string, string> }>(site, "POST", "/app/metadata", { postId: doc.target.postId, metadata: metaPayload(doc) });
      wordpress = { previous: res.before ?? { [META_FIELD[kind]!]: doc.before ?? "" } };
      await syncCache(db, site, doc, res.fields ?? metaPayload(doc), userId, "applied");
    } else if (EDIT_KINDS.includes(kind)) {
      const res = await wpRequest<{ revisionId?: number }>(site, "POST", "/app/content", { postId: doc.target.postId, content: doc.after, expectedHash: doc.beforeHash });
      wordpress = { revisionId: res.revisionId ?? null };
      await syncCache(db, site, doc, {}, userId, "applied");
    } else if (kind === "redirect") {
      const res = await wpRequest<{ previous?: unknown }>(site, "POST", "/app/redirects", doc.after);
      wordpress = { previous: res.previous ?? null };
    } else if (kind === "robots_txt") {
      const res = await wpRequest<{ previous?: string }>(site, "POST", "/app/robots", { text: doc.after });
      wordpress = { previous: res.previous ?? "" };
    } else if (kind === "sitemap") {
      const status = await wpRequest<{ enabled?: boolean | null }>(site, "GET", "/sitemap");
      await wpRequest(site, "POST", "/sitemap", { enabled: doc.after, approved: true });
      wordpress = { previous: status.enabled ?? null };
    } else throw new WordPressError("This kind of change cannot be applied to WordPress.");
    await move(db, site, id, "applied", userId, { wordpress, appliedAt: new Date() });
    return { applied: true };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : "The change failed.";
    await move(db, site, id, "failed", userId, { failure: message }).catch(() => undefined);
    throw new Error(message);
  }
}

export async function rollbackProposal(db: Db, site: Site, id: string, userId: string) {
  const doc = await getProposalDoc(db, site, id);
  if (!doc) throw new Error("Change not found.");
  if (doc.method !== "wordpress" || !["applied", "verified"].includes(doc.status)) throw new Error("Only applied WordPress changes can be rolled back.");
  const kind = doc.kind as ChangeKind, prior = doc.wordpress ?? {};
  if (kind in META_FIELD) await wpRequest(site, "POST", "/app/metadata", { postId: doc.target.postId, metadata: prior.previous ?? { [META_FIELD[kind]!]: "" } });
  else if (EDIT_KINDS.includes(kind)) { if (!prior.revisionId) throw new Error("WordPress did not return a revision to restore."); await wpRequest(site, "POST", "/app/content/restore", { postId: doc.target.postId, revisionId: prior.revisionId }); }
  else if (kind === "redirect") await wpRequest(site, "POST", "/app/redirects", prior.previous ? prior.previous : { source: doc.after.source, remove: true });
  else if (kind === "robots_txt") await wpRequest(site, "POST", "/app/robots", { text: prior.previous ?? "" });
  else if (kind === "sitemap") { if (typeof prior.previous !== "boolean") throw new Error("The previous sitemap state is unknown; change it manually."); await wpRequest(site, "POST", "/sitemap", { enabled: prior.previous, approved: true }); }
  await move(db, site, id, "rolled_back", userId, { rolledBackAt: new Date() });
  if (kind in META_FIELD) await syncCache(db, site, doc, prior.previous ?? {}, userId, "rolled_back");
  return { rolledBack: true };
}
