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
import { getConnection, ghRequest, readRepoFile, GithubError } from "./github";
import { pathKey, revertOverride, scriptCan, setOverride } from "./snippet";
import { fetchPublicHtml } from "@/lib/seo/crawler";

/** Network seam so tests can supply a page without a real website. */
const io = globalThis as unknown as { __proposalIO?: { fetchPage: (url: string, domain: string) => Promise<string> } };
export const proposalIO = (io.__proposalIO ??= { fetchPage: (url: string, domain: string) => fetchPublicHtml(url, domain).then((r) => r.html) });

const SINGLE_VALUE_KINDS = ["meta_title", "meta_description", "canonical", "robots", "schema"];
const ACTIVE_STATUSES = ["proposed", "approved", "pr_open"];
const plain = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const countOf = (haystack: string, needle: string) => { let n = 0, i = 0; while (needle && (i = haystack.indexOf(needle, i)) >= 0) { n++; i += needle.length; } return n; };

export type Site = Document & WpSite & { organizationId?: unknown; ownerId?: string };
export type Edit = { find: string; replace: string };
export type ProposalInput = { method: "wordpress" | "code" | "script"; kind: ChangeKind; target: { url?: string; postId?: number; file?: string }; after?: unknown; edits?: Edit[]; rationale: string; issueRuleId?: string; evidence?: string };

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

/** Same as applyEdits, but a file saved with Windows line endings still matches edits written with plain newlines. */
export function applyFileEdits(content: string, edits: Edit[]): string {
  if (!content.includes("\r\n")) return applyEdits(content, edits);
  return applyEdits(content, edits.map((edit) => ({ find: edit.find.replace(/\r?\n/g, "\r\n"), replace: edit.replace.replace(/\r?\n/g, "\r\n") })));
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

/**
 * Models often wrap a value in the HTML it will end up in (<title>…</title>, <meta …>, <script type="application/ld+json">…</script>)
 * or double-escape JSON quotes. Take out what they meant, so a title never goes live as "<title>Hello</title>".
 */
export function normalizeValue(kind: ChangeKind, value: unknown): unknown {
  if (kind === "schema" && value && typeof value === "object") return JSON.stringify(value);
  if (typeof value !== "string") return value;
  let text = value.trim();
  const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"))?.slice(1).find((part) => part !== undefined);
  if (kind === "meta_title") text = text.match(/^<title\b[^>]*>([\s\S]*?)<\/title\s*>$/i)?.[1]?.trim() ?? text;
  else if (kind === "meta_description") { const tag = text.match(/^<meta\b[^>]*>$/i)?.[0]; text = (tag && attr(tag, "content")) || text; }
  else if (kind === "canonical") { const tag = text.match(/^<link\b[^>]*>$/i)?.[0]; text = (tag && attr(tag, "href")) || text; }
  else if (kind === "schema") {
    text = text.match(/^<script\b[^>]*>([\s\S]*?)<\/script\s*>$/i)?.[1]?.trim() ?? text;
    try { JSON.parse(text); } catch { const fixed = text.replace(/\\"/g, '"').replace(/\\n/g, "\n"); try { JSON.parse(fixed); text = fixed; } catch { /* reported by the caller */ } }
  }
  return text;
}

export async function createProposal(db: Db, site: Site, userId: string, source: "agent" | "mcp", raw: Record<string, unknown>) {
  const kind = raw.kind;
  if (!isChangeKind(kind)) throw new Error("Unsupported change kind.");
  const method = raw.method === "wordpress" ? "wordpress" : raw.method === "code" ? "code" : raw.method === "script" ? "script" : null;
  if (!method) throw new Error("method must be wordpress, code or script.");
  const rationale = typeof raw.rationale === "string" ? raw.rationale.trim().slice(0, 1000) : "";
  if (rationale.length < 10) throw new Error("Explain why this change is needed (at least 10 characters), citing the evidence.");
  const targetRaw = (raw.target && typeof raw.target === "object" ? raw.target : {}) as Record<string, unknown>;
  const target = { url: typeof targetRaw.url === "string" ? targetRaw.url.slice(0, 2048) : undefined, postId: Number.isSafeInteger(targetRaw.postId) ? Number(targetRaw.postId) : undefined, file: typeof targetRaw.file === "string" ? targetRaw.file.slice(0, 300) : undefined };
  let after = raw.after;
  if (kind === "schema" || kind === "meta_title" || kind === "meta_description" || kind === "canonical") after = normalizeValue(kind as ChangeKind, after);
  if (typeof after === "string" && after.length > LIMITS.value) throw new Error("The new value is too long.");
  let before: unknown = null;
  let edits: Edit[] | undefined;
  let afterContent: string | undefined;
  let beforeHash: string | undefined;
  let codeVia: "github" | undefined;

  if (method === "script") {
    // The SEO Studio script applies this when the page loads, on any site where it is installed.
    if (!site.snippetInstalledAt) throw new Error("The SEO Studio script is not installed on this website yet. Tell the user to open Connections, add the script to the site's head, and check the installation.");
    if (!scriptCan(kind)) throw new Error("The SEO Studio script cannot apply this kind of change (it covers titles, descriptions, canonical, robots, structured data and image alt text). Give the user the exact steps instead.");
    if (!target.url || !pathKey(target.url)) throw new Error("Pass target.url, the page this change is for.");
    let host = "";
    try { host = new URL(target.url).hostname.toLowerCase().replace(/^www\./, ""); } catch { /* handled below */ }
    if (host !== site.domain && !host.endsWith(`.${site.domain}`)) throw new Error("target.url must be a page on this website.");
    if (kind === "alt_text") {
      const a = after as { src?: unknown; alt?: unknown } | undefined;
      if (typeof a?.src !== "string" || typeof a?.alt !== "string" || !a.src.trim() || !a.alt.trim()) throw new Error("For image alt text pass after: { src, alt }, where src is part of the image address.");
      after = { src: a.src.trim().slice(0, 500), alt: a.alt.trim().slice(0, 500) };
    } else {
      if (typeof after !== "string" || !after.trim()) throw new Error(raw.edits ? "For method script pass after (the new value as plain text), not edits. Edits are for code changes." : "after must be the new text for this change.");
      if (kind === "schema") { try { JSON.parse(after); } catch { throw new Error("Schema must be valid JSON: pass the JSON-LD object as after, without a script tag."); } }
      if ((kind === "meta_title" || kind === "meta_description" || kind === "robots") && /<\/?[a-z!]/i.test(after)) throw new Error("This value must be plain text, without HTML tags.");
      if (kind === "canonical" && !/^https?:\/\/\S+$/i.test(after.trim())) throw new Error("The canonical must be a full URL starting with https://.");
      if (kind === "meta_title" && after.length > 300) throw new Error("The title is too long.");
      if (kind === "meta_description" && after.length > 600) throw new Error("The description is too long.");
      after = after.trim();
    }
    // What the page says now, from the latest crawl, so the preview shows a real before and after.
    const variants = [target.url, target.url.endsWith("/") ? target.url.slice(0, -1) : `${target.url}/`];
    const seen = await db.collection("seo_pages").findOne({ ...scope(site), url: { $in: variants } }, { sort: { crawledAt: -1 }, projection: { title: 1, description: 1, canonical: 1, robots: 1 } });
    const now = seen ? ({ meta_title: seen.title, meta_description: seen.description, canonical: seen.canonical, robots: seen.robots } as Record<string, unknown>)[kind] : undefined;
    before = typeof now === "string" ? now : null;
  } else if (method === "wordpress") {
    if (!wordpressReady(site)) throw new Error("This website has no connected WordPress plugin. Use method code, or connect the plugin first.");
    const needsPost = kind in META_FIELD || EDIT_KINDS.includes(kind);
    if (needsPost) {
      if (!target.postId && target.url) { const found = (await postsByUrl(db, site, [target.url])).get(pageKey(target.url)); if (found) { target.postId = Number(found.wordpressPostId); target.url = String(found.url); } }
      // A page that is not a WordPress post (a Next.js route, a static file) lives in code: record it as a code change instead of refusing.
      if (!target.postId && target.url && !raw.fromWordpress) return createProposal(db, site, userId, source, { ...raw, method: "code", fromWordpress: true });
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
    const github = await getConnection(db, site);
    if (github && target.file && raw.edits) {
      // GitHub is connected: check the edit against the real file now, so the preview is exactly what the pull request will contain.
      edits = cleanEdits(raw.edits);
      let file;
      try { file = await readRepoFile(db, site, { path: target.file }); } catch (error) { throw new Error(error instanceof GithubError ? error.message : "The file could not be read from GitHub."); }
      applyFileEdits(file.content, edits);
      before = edits.map((edit) => edit.find).join("\n…\n").slice(0, LIMITS.value);
      after = edits.map((edit) => edit.replace).join("\n…\n").slice(0, LIMITS.value);
      beforeHash = sha(file.content);
      codeVia = "github";
    } else {
      if (github && (target.file || raw.edits)) throw new Error("To change code through GitHub, pass both target.file (from find_repo_files) and edits copied exactly from read_repo_file.");
      if (after === undefined && !raw.edits) throw new Error("Pass the intended new value in after.");
      if (raw.edits) edits = cleanEdits(raw.edits);
      if (edits?.length) {
        // No repository to check against: the text to replace must really be on the live page, exactly once.
        if (!target.url) throw new Error("Pass target.url, the live page this edit is for.");
        let html: string;
        try { html = await proposalIO.fetchPage(target.url, site.domain); } catch { throw new Error(`Could not open ${target.url} live (it must return a normal page). Use a page URL from the audit, and do not invent text.`); }
        const text = plain(html);
        for (const edit of edits) {
          const find = edit.find.trim();
          const hits = Math.max(countOf(html, edit.find), countOf(text, plain(find)));
          if (hits !== 1) throw new Error(hits ? `The text "${find.slice(0, 80)}" appears ${hits} times on that page. Use a longer, unique piece of text.` : `The text "${find.slice(0, 80)}" is not on that page. Use only text that appears on the page (the audit data shows it).`);
        }
        before = edits.map((edit) => edit.find).join("\n…\n").slice(0, LIMITS.value);
        after = edits.map((edit) => edit.replace).join("\n…\n").slice(0, LIMITS.value);
      }
    }
  }

  if (SINGLE_VALUE_KINDS.includes(kind)) {
    // One page, one value: a second pending fix for the same thing would conflict with the first.
    const clash = await db.collection(COLLECTION).findOne({ ...scope(site), kind, status: { $in: ACTIVE_STATUSES }, ...(target.url ? { "target.url": target.url } : target.postId ? { "target.postId": target.postId } : { "target.file": target.file ?? "__none__" }) }, { projection: { proposalId: 1, status: 1 } });
    if (clash) throw new Error(`This page already has a ${String(kind).replace("_", " ")} fix (${clash.status}). Reject or finish that one first instead of adding a second.`);
  }

  const now = new Date();
  const doc = {
    proposalId: randomUUID(), ...scope(site), organizationId: site.organizationId, ownerId: userId, createdBy: userId, source,
    method, kind, target, before, after: afterContent ?? after, edits, beforeHash, codeVia, rationale, issueRuleId: typeof raw.issueRuleId === "string" ? raw.issueRuleId.slice(0, 80) : undefined,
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
  if (doc.status !== "approved") throw new Error("Approve this change before applying it.");
  if (doc.method === "code") return openPullRequest(db, site, doc, id, userId);
  if (doc.method === "script") return applyScript(db, site, doc, id, userId);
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

/** Applies an approved change through the SEO Studio script: records it for the page, and the script serves it on the next page load. */
async function applyScript(db: Db, site: Site, doc: Document, id: string, userId: string) {
  try {
    if (!site.snippetInstalledAt) throw new Error("The SEO Studio script is not installed on this website. Open Connections, add it to the site's head, and check the installation.");
    const { previous } = await setOverride(db, site, String(doc.target?.url ?? ""), doc.kind as ChangeKind, doc.after);
    await move(db, site, id, "applied", userId, { script: { previous }, appliedAt: new Date() });
    return { applied: true };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : "The change failed.";
    await move(db, site, id, "failed", userId, { failure: message }).catch(() => undefined);
    throw new Error(message);
  }
}

/** Applies an approved code change: a new branch, one commit, and a pull request. Nothing reaches the live site until the user merges it. */
async function openPullRequest(db: Db, site: Site, doc: Document, id: string, userId: string) {
  try {
    const conn = await getConnection(db, site);
    if (!conn) throw new GithubError("GitHub is not connected. Open Dashboard > AI agent > Connections to connect the repository, then try again.");
    if (doc.codeVia !== "github" || !doc.target?.file || !Array.isArray(doc.edits)) throw new GithubError("This change has no file edits, so SEO Studio cannot open a pull request for it. Ask the agent to propose it again.");
    const file = await readRepoFile(db, site, { path: doc.target.file });
    if (sha(file.content) !== doc.beforeHash) throw new GithubError("The file changed on GitHub after this preview was made. Ask the agent to propose the change again.");
    const updated = applyFileEdits(file.content, doc.edits as Edit[]);
    const base = await ghRequest(conn, "GET", `/repos/${conn.repo}/git/ref/heads/${encodeURIComponent(conn.branch)}`) as { object?: { sha?: string } };
    if (!base.object?.sha) throw new GithubError("The base branch could not be read from GitHub.");
    const branch = `seo-studio/${String(doc.kind).replace(/_/g, "-")}-${String(doc.proposalId).slice(0, 8)}-${Date.now().toString(36)}`;
    await ghRequest(conn, "POST", `/repos/${conn.repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: base.object.sha });
    try {
      await ghRequest(conn, "PUT", `/repos/${conn.repo}/contents/${String(doc.target.file).split("/").map(encodeURIComponent).join("/")}`, { message: `SEO: ${String(doc.kind).replace(/_/g, " ")} (${doc.target.file})`, content: Buffer.from(updated, "utf8").toString("base64"), branch, sha: file.sha });
      const pr = await ghRequest(conn, "POST", `/repos/${conn.repo}/pulls`, {
        title: `SEO: ${String(doc.kind).replace(/_/g, " ")} on ${doc.target.url ?? doc.target.file}`.slice(0, 200), head: branch, base: conn.branch,
        body: [`**Why:** ${doc.rationale}`, doc.evidence ? `**Evidence:** ${doc.evidence}` : "", `**File:** \`${doc.target.file}\``, "", "Opened by SEO Studio after the change was approved in the dashboard. Review it, run your checks, and merge it to publish. Nothing changes on the live site until you merge.", `Change id: ${doc.proposalId}`].filter(Boolean).join("\n\n"),
      }) as { html_url?: string; number?: number };
      if (!pr.html_url) throw new GithubError("GitHub did not return the pull request.");
      await move(db, site, id, "pr_open", userId, { pullRequestUrl: pr.html_url, github: { branch, number: pr.number ?? null, file: doc.target.file }, appliedAt: new Date() });
      return { applied: false, pullRequestUrl: pr.html_url };
    } catch (error) {
      await ghRequest(conn, "DELETE", `/repos/${conn.repo}/git/refs/heads/${branch}`).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : "The pull request could not be opened.";
    await move(db, site, id, "failed", userId, { failure: message }).catch(() => undefined);
    throw new Error(message);
  }
}

/** Looks at open pull requests: a merged one means the change is in the code (applied); one closed without merging is marked failed. */
export async function syncPullRequests(db: Db, site: Site, userId: string) {
  const open = await db.collection(COLLECTION).find({ ...scope(site), status: "pr_open", "github.number": { $type: "number" } }, { projection: { proposalId: 1, github: 1 } }).limit(10).toArray();
  if (!open.length) return 0;
  const conn = await getConnection(db, site);
  if (!conn) return 0;
  let changed = 0;
  for (const doc of open) {
    try {
      const pr = await ghRequest(conn, "GET", `/repos/${conn.repo}/pulls/${doc.github.number}`) as { state?: string; merged?: boolean };
      if (pr.merged) { await move(db, site, String(doc.proposalId), "applied", userId, { mergedAt: new Date() }); changed++; }
      else if (pr.state === "closed") { await move(db, site, String(doc.proposalId), "failed", userId, { failure: "The pull request was closed without being merged." }); changed++; }
    } catch { /* GitHub unreachable: leave it as it is */ }
  }
  return changed;
}

export async function rollbackProposal(db: Db, site: Site, id: string, userId: string) {
  const doc = await getProposalDoc(db, site, id);
  if (!doc) throw new Error("Change not found.");
  if (doc.method === "script" && ["applied", "verified"].includes(doc.status)) {
    await revertOverride(db, site, String(doc.target?.url ?? ""), doc.kind as ChangeKind, doc.after, doc.script?.previous ?? null);
    await move(db, site, id, "rolled_back", userId, { rolledBackAt: new Date() });
    return { rolledBack: true };
  }
  if (doc.method !== "wordpress" || !["applied", "verified"].includes(doc.status)) throw new Error("Only applied WordPress or script changes can be rolled back.");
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
