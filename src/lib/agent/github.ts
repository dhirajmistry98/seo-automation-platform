/**
 * GitHub access for code fixes: one repository per website, a user-supplied fine-grained token stored encrypted,
 * and a small set of calls (read files, open a pull request). SEO Studio never pushes to the default branch:
 * every change goes to a new branch and a pull request that the user reviews and merges.
 */
import type { Db } from "mongodb";
import { decryptWordPressToken, encryptWordPressToken } from "@/lib/integrations/wordpress";
import { GithubError, request, setGithubTransport } from "./github-http";
import { installationToken, invalidateInstallationToken } from "./github-app";

export { GithubError, setGithubTransport };

const COLLECTION = "github_connections";
export const MAX_FILE_BYTES = 200_000;


type SiteRef = { organizationId?: unknown; domain: string };
export type GithubConnection = { repo: string; branch: string; tokenEncrypted?: string; authType?: "token" | "app"; installationId?: number; status?: string; disconnectedReason?: string; login?: string | null; connectedAt?: Date };

const scope = (site: SiteRef) => ({ organizationId: site.organizationId, websiteDomain: site.domain });

/** Files that can hold secrets or are not source: the agent can neither list nor read them. */
const SENSITIVE = /(^|\/)(\.env[^/]*|\.npmrc|\.netrc|\.pypirc|id_rsa[^/]*|id_ed25519[^/]*|[^/]*\.(pem|key|p12|pfx|keystore)|credentials[^/]*|secrets?(\.[^/]*)?|service-account[^/]*\.json)$/i;
const NOT_SOURCE = /(^|\/)(node_modules|\.git|\.next|dist|build|out|coverage|vendor|\.vercel|\.turbo)\//i;
const SOURCE_FILE = /\.(tsx?|jsx?|mjs|cjs|html?|php|vue|svelte|astro|md|mdx|json|ya?ml|xml|txt|css|scss|liquid|twig|erb|ejs|hbs|njk|py|rb)$/i;
const LOCKFILES = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|composer\.lock)$/i;

export function isReadablePath(path: string) {
  return Boolean(path) && path.length <= 300 && !path.startsWith("/") && !path.split("/").some((part) => part === ".." || part === "." || part === "") && !SENSITIVE.test(path) && !NOT_SOURCE.test(path) && !LOCKFILES.test(path);
}

export function parseRepo(input: unknown) {
  const raw = typeof input === "string" ? input.trim().replace(/^https:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, "") : "";
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(raw)) throw new GithubError("Enter the repository as owner/name, for example acme/website.");
  return raw;
}

/** The saved connection, or null when there is none or it was disconnected (app removed or suspended, repository removed). */
export async function getConnection(db: Db, site: SiteRef): Promise<GithubConnection | null> {
  const conn = (await db.collection(COLLECTION).findOne(scope(site))) as unknown as GithubConnection | null;
  return conn && conn.status !== "disconnected" ? conn : null;
}

/** What the browser and the agent may know: never the token. */
export async function githubStatus(db: Db, site: SiteRef) {
  const raw = (await db.collection(COLLECTION).findOne(scope(site))) as unknown as GithubConnection | null;
  if (raw && raw.status === "disconnected") return { connected: false as const, reason: raw.disconnectedReason ?? "GitHub access was removed. Connect GitHub again." };
  const conn = raw;
  return conn ? { connected: true as const, repo: conn.repo, branch: conn.branch, login: conn.login ?? null, connectedAt: conn.connectedAt ?? null, via: conn.authType === "app" ? "app" as const : "token" as const } : { connected: false as const };
}

type Method = "GET" | "POST" | "PUT" | "DELETE";

/**
 * SEO Studio only ever writes to a new seo-studio/ branch and opens pull requests. It never pushes to the default branch,
 * never merges, and never touches anything else, whatever the connection type or the caller asks for.
 */
export function assertSafeWrite(method: Method, path: string, body?: unknown) {
  if (method === "GET") return;
  const b = (body ?? {}) as Record<string, unknown>;
  const mine = (value: unknown, prefix = "") => typeof value === "string" && value.startsWith(`${prefix}seo-studio/`);
  const ok =
    (method === "POST" && /^\/repos\/[^/]+\/[^/]+\/git\/refs$/.test(path) && mine(b.ref, "refs/heads/")) ||
    (method === "PUT" && /^\/repos\/[^/]+\/[^/]+\/contents\/[^?]+$/.test(path) && mine(b.branch)) ||
    (method === "POST" && /^\/repos\/[^/]+\/[^/]+\/pulls$/.test(path) && mine(b.head)) ||
    (method === "DELETE" && /^\/repos\/[^/]+\/[^/]+\/git\/refs\/heads\/seo-studio\//.test(path));
  if (!ok) throw new GithubError("SEO Studio may only create its own branch and open a pull request. This request was blocked.");
}

export async function ghRequest(conn: GithubConnection, method: Method, path: string, body?: unknown) {
  assertSafeWrite(method, path, body);
  if (conn.authType === "app" && conn.installationId) {
    const repo = conn.repo.split("/")[1];
    for (let attempt = 0; ; attempt++) {
      const token = await installationToken(conn.installationId, repo);
      try { return await request(token, method, path, body); } catch (error) {
        // An installation token that expired or was revoked: mint a fresh one and retry once.
        if (attempt === 0 && error instanceof GithubError && error.status === 401) { invalidateInstallationToken(conn.installationId, repo); continue; }
        throw error;
      }
    }
  }
  if (!conn.tokenEncrypted) throw new GithubError("GitHub is not connected for this website. Connect GitHub again.");
  return request(decryptWordPressToken(conn.tokenEncrypted), method, path, body);
}

/** Checks the token against the repository before saving anything, so a wrong token is refused on the spot. */
export async function connectGithub(db: Db, site: SiteRef, userId: string, input: { repo?: unknown; token?: unknown; branch?: unknown }) {
  const repo = parseRepo(input.repo);
  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (token.length < 20 || token.length > 255 || !/^[A-Za-z0-9_-]+$/.test(token)) throw new GithubError("Paste a GitHub access token (it starts with github_pat_ or ghp_).");
  if (!process.env.WORDPRESS_TOKEN_ENCRYPTION_KEY) {
    console.warn("GitHub connection unavailable: WORDPRESS_TOKEN_ENCRYPTION_KEY is not set (it also encrypts GitHub tokens).");
    throw new GithubError("Connecting GitHub is temporarily unavailable. Please try again later.");
  }
  const info = await request(token, "GET", `/repos/${repo}`) as { default_branch?: string; permissions?: { push?: boolean }; full_name?: string };
  if (info.permissions && info.permissions.push === false) throw new GithubError("This token can read the repository but cannot write to it. Create a token with Contents and Pull requests set to Read and write.");
  const requested = typeof input.branch === "string" ? input.branch.trim() : "";
  if (requested && !/^[A-Za-z0-9._/-]{1,100}$/.test(requested)) throw new GithubError("That branch name is not valid.");
  const branch = requested || info.default_branch || "main";
  await request(token, "GET", `/repos/${repo}/branches/${encodeURIComponent(branch)}`);
  const who = await request(token, "GET", "/user").catch(() => ({})) as { login?: string };
  const now = new Date();
  await db.collection(COLLECTION).updateOne(scope(site), { $set: { ...scope(site), ownerId: userId, repo: info.full_name || repo, branch, login: who.login ?? null, tokenEncrypted: encryptWordPressToken(token), authType: "token", status: "connected", connectedBy: userId, connectedAt: now }, $unset: { installationId: "", disconnectedReason: "" } }, { upsert: true });
  await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, organizationId: site.organizationId, websiteDomain: site.domain, action: "integration.github.connected", repo, createdAt: now });
  return { repo: info.full_name || repo, branch, login: who.login ?? null };
}

export async function disconnectGithub(db: Db, site: SiteRef, userId: string) {
  await db.collection(COLLECTION).deleteOne(scope(site));
  await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, organizationId: site.organizationId, websiteDomain: site.domain, action: "integration.github.disconnected", createdAt: new Date() });
}

async function need(db: Db, site: SiteRef) {
  const conn = await getConnection(db, site);
  if (!conn) throw new GithubError("GitHub is not connected for this website. Ask the user to open Dashboard > AI agent > Connections and connect the repository.");
  return conn;
}

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter((part) => part.length >= 2);

/** Files whose path matches the words in `query`, and files that contain the exact `text` (for example an H1 from the audit). */
export async function findRepoFiles(db: Db, site: SiteRef, input: { query?: unknown; text?: unknown }) {
  const conn = await need(db, site);
  const query = typeof input.query === "string" ? input.query.slice(0, 200) : "";
  const text = typeof input.text === "string" ? input.text.replace(/["\\\n\r]/g, " ").trim().slice(0, 100) : "";
  const tree = await ghRequest(conn, "GET", `/repos/${conn.repo}/git/trees/${encodeURIComponent(conn.branch)}?recursive=1`) as { tree?: { path: string; type: string; size?: number }[]; truncated?: boolean };
  const terms = words(query);
  const files = (tree.tree ?? []).filter((item) => item.type === "blob" && isReadablePath(item.path) && SOURCE_FILE.test(item.path) && (item.size ?? 0) <= MAX_FILE_BYTES);
  const byPath = terms.length
    ? files.map((item) => { const lower = item.path.toLowerCase(); const segments = lower.split(/[^a-z0-9]+/); return { path: item.path, score: terms.reduce((sum, term) => sum + (segments.includes(term) ? 2 : lower.includes(term) ? 1 : 0), 0) }; }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.path.length - b.path.length).slice(0, 20).map((item) => item.path)
    : files.filter((item) => /(^|\/)(app|pages|src\/app|src\/pages|templates|views|layouts?|public)\//i.test(item.path)).slice(0, 30).map((item) => item.path);
  let byContent: string[] = [];
  if (text.length >= 4) {
    const found = await ghRequest(conn, "GET", `/search/code?q=${encodeURIComponent(`"${text}" repo:${conn.repo}`)}&per_page=10`).catch(() => ({})) as { items?: { path?: string }[] };
    byContent = (found.items ?? []).flatMap((item) => (typeof item.path === "string" && isReadablePath(item.path) ? [item.path] : [])).slice(0, 10);
  }
  return { repo: conn.repo, branch: conn.branch, pathMatches: byPath, contentMatches: byContent, truncated: Boolean(tree.truncated), note: "Read a file with read_repo_file before proposing an edit." };
}

/** One file from the connected branch. `around` returns just the lines near that text, which keeps results small. */
export async function readRepoFile(db: Db, site: SiteRef, input: { path?: unknown; around?: unknown; maxChars?: number }) {
  const conn = await need(db, site);
  const path = typeof input.path === "string" ? input.path.trim() : "";
  if (!isReadablePath(path)) throw new GithubError("That file cannot be read. Use a source file path returned by find_repo_files.");
  const file = await ghRequest(conn, "GET", `/repos/${conn.repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(conn.branch)}`) as { type?: string; size?: number; content?: string; encoding?: string; sha?: string };
  if (file.type !== "file" || file.encoding !== "base64" || typeof file.content !== "string") throw new GithubError("That path is not a file.");
  if ((file.size ?? 0) > MAX_FILE_BYTES) throw new GithubError("That file is too large to edit through SEO Studio.");
  const content = Buffer.from(file.content, "base64").toString("utf8");
  return { path, sha: file.sha ?? "", content, repo: conn.repo, branch: conn.branch };
}

/** The part of a file the agent needs: lines around a match, with line numbers, capped in size. */
export function excerpt(content: string, around: string, maxChars = 3000) {
  const lines = content.split("\n");
  const at = around ? lines.findIndex((line) => line.includes(around)) : -1;
  const from = at >= 0 ? Math.max(0, at - 12) : 0;
  const out: string[] = [];
  let size = 0;
  for (let i = from; i < lines.length; i++) {
    const row = `${i + 1}: ${lines[i]}`;
    if (size + row.length > maxChars) break;
    out.push(row); size += row.length + 1;
  }
  return { lines: out.join("\n"), startLine: from + 1, totalLines: lines.length, matched: at >= 0, truncated: from + out.length < lines.length };
}
