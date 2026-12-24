/**
 * "Connect GitHub" through a GitHub App.
 *
 * - The user installs the app, and is sent back with a signed, single-use `state` tied to their sign-in.
 * - The installation_id in the callback URL is never trusted: GitHub user authorization (the `code`) must show
 *   that this very user can access that installation before it is saved.
 * - Only the installation ID is stored. Short-lived installation tokens are created on the server, limited to the
 *   one selected repository and to the three permissions the app needs. Private key and client secret live in env.
 * - Webhooks (signature verified) disconnect a site when the app is removed or suspended, or the repo is removed.
 */
import { createHash, createHmac, createSign, randomBytes, timingSafeEqual } from "node:crypto";
import type { Db } from "mongodb";
import { GithubError, request, githubTransport } from "./github-http";

const CONNECTIONS = "github_connections";
const STATES = "github_app_states";
const PENDING = "github_app_pending";
const STATE_MINUTES = 10;
const PENDING_MINUTES = 30;
/** Exactly what the app may do. Contents and Pull requests write, Metadata read: nothing else. */
export const APP_PERMISSIONS = { contents: "write", pull_requests: "write", metadata: "read" } as const;

type SiteRef = { organizationId?: unknown; domain: string };
const scope = (site: SiteRef) => ({ organizationId: site.organizationId, websiteDomain: site.domain });

export type AppConfig = { appId: string; slug: string; clientId: string; clientSecret: string; privateKey: string };

/** Server-only settings. Returns null when the app is not set up, so the token option stays the only choice. */
export function appConfig(): AppConfig | null {
  const appId = process.env.GITHUB_APP_ID?.trim();
  const slug = process.env.GITHUB_APP_SLUG?.trim();
  const clientId = process.env.GITHUB_APP_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_APP_CLIENT_SECRET?.trim();
  let key = process.env.GITHUB_APP_PRIVATE_KEY?.trim() ?? "";
  if (key && !key.includes("BEGIN")) { try { key = Buffer.from(key, "base64").toString("utf8"); } catch { key = ""; } }
  key = key.replace(/\\n/g, "\n");
  if (!appId || !slug || !clientId || !clientSecret || !key.includes("PRIVATE KEY")) return null;
  if (!/^[A-Za-z0-9-]{1,100}$/.test(slug)) return null;
  return { appId, slug, clientId, clientSecret, privateKey: key };
}
export const appConfigured = () => Boolean(appConfig());
const need = () => { const c = appConfig(); if (!c) throw new GithubError("Connect GitHub is not set up on this server yet. Use an access token instead."); return c; };

const b64url = (input: Buffer | string) => Buffer.from(input).toString("base64url");

/** The app's own short-lived identity (10 minutes at most), used only to ask GitHub for installation tokens. */
export function appJwt(config = need(), now = Math.floor(Date.now() / 1000)) {
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ iat: now - 60, exp: now + 540, iss: config.appId }));
  const signature = createSign("RSA-SHA256").update(`${head}.${body}`).sign(config.privateKey);
  return `${head}.${body}.${b64url(signature)}`;
}

// ---- installation tokens: memory only, never saved ----
// On globalThis so every module copy (route bundles, tests) shares one cache and one invalidation.
const holder = globalThis as typeof globalThis & { __seoStudioInstallationTokens?: Map<string, { token: string; expiresAt: number }> };
const cache = (holder.__seoStudioInstallationTokens ??= new Map());
const cacheKey = (id: number, repo: string | null) => `${id}:${repo ?? "*"}`;
export const invalidateInstallationToken = (id: number, repo: string | null) => { cache.delete(cacheKey(id, repo)); };
export const clearInstallationTokens = () => cache.clear();

/** A token for one installation, limited to one repository (or, for listing repositories, to Metadata read only). */
export async function installationToken(installationId: number, repo: string | null) {
  const key = cacheKey(installationId, repo);
  const hit = cache.get(key);
  if (hit && hit.expiresAt - Date.now() > 120_000) return hit.token;
  const body = repo ? { repositories: [repo], permissions: APP_PERMISSIONS } : { permissions: { metadata: "read" } };
  let data: { token?: string; expires_at?: string };
  try { data = await request(appJwt(), "POST", `/app/installations/${installationId}/access_tokens`, body) as typeof data; } catch (error) {
    if (error instanceof GithubError && (error.status === 404 || error.status === 403)) throw new GithubError("The SEO Studio GitHub App is no longer installed or was suspended. Connect GitHub again.", 404);
    if (error instanceof GithubError && error.status === 422) throw new GithubError("This repository is no longer available to the SEO Studio GitHub App. Choose a repository again.", 422);
    throw error;
  }
  if (!data.token) throw new GithubError("GitHub did not return an access token.");
  cache.set(key, { token: data.token, expiresAt: data.expires_at ? Date.parse(data.expires_at) : Date.now() + 50 * 60_000 });
  return data.token;
}

// ---- state: signed, single use, tied to the signed-in user ----
function stateKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new GithubError("The server is missing its signing secret.");
  return createHash("sha256").update(`github-app-state:${secret}`).digest();
}
const sign = (id: string, userId: string) => createHmac("sha256", stateKey()).update(`${id}.${userId}`).digest("base64url");
const stateHash = (state: string) => createHash("sha256").update(state).digest("hex");

let indexed = false;
async function ensureIndexes(db: Db) {
  if (indexed) return;
  await db.collection(STATES).createIndex({ stateHash: 1 }, { unique: true });
  await db.collection(STATES).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection(PENDING).createIndex({ userId: 1, websiteDomain: 1, organizationId: 1 }, { unique: true });
  await db.collection(PENDING).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  indexed = true;
}

/** Step 1: the URL of GitHub's install page, with a state only this user, for this website, can complete. */
export async function startInstall(db: Db, site: SiteRef, userId: string) {
  const config = need();
  await ensureIndexes(db);
  const id = randomBytes(24).toString("base64url");
  const state = `${id}.${sign(id, userId)}`;
  const now = new Date();
  await db.collection(STATES).insertOne({ stateHash: stateHash(state), userId, ...scope(site), createdAt: now, expiresAt: new Date(now.getTime() + STATE_MINUTES * 60_000) });
  return { url: `https://github.com/apps/${config.slug}/installations/new?state=${encodeURIComponent(state)}` };
}

export type CallbackResult = { ok: true; domain: string; organizationId: unknown } | { ok: false; reason: "invalid_state" | "denied" | "not_authorized" | "failed"; domain?: string };

/** Step 2: GitHub sends the browser back. Everything in the URL is treated as untrusted until proven. */
export async function completeCallback(db: Db, userId: string, params: { state?: string | null; code?: string | null; installationId?: string | null; error?: string | null }): Promise<CallbackResult> {
  const config = need();
  await ensureIndexes(db);
  const state = params.state ?? "";
  const [id, mac] = state.split(".");
  if (!id || !mac) return { ok: false, reason: "invalid_state" };
  const expected = Buffer.from(sign(id, userId)), given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "invalid_state" };
  // Single use: the state is consumed here, before anything else, so a replay (or a second tab) fails.
  const used = await db.collection(STATES).findOneAndUpdate({ stateHash: stateHash(state), userId, consumedAt: { $exists: false }, expiresAt: { $gt: new Date() } }, { $set: { consumedAt: new Date() } }) as unknown as { value?: Record<string, unknown> } | Record<string, unknown> | null;
  const row = (used && "value" in used ? used.value : used) as Record<string, unknown> | null | undefined;
  if (!row) return { ok: false, reason: "invalid_state" };
  const domain = String(row.websiteDomain);
  if (params.error || !params.code) return { ok: false, reason: "denied", domain };
  const installationId = Number(params.installationId);
  if (!Number.isSafeInteger(installationId) || installationId <= 0) return { ok: false, reason: "failed", domain };
  try {
    // Prove this user can access this installation, using their own GitHub authorization. The user token is used once and dropped.
    const userToken = await exchangeCode(config, params.code);
    const mine = await userInstallations(userToken);
    const found = mine.find((item) => item.id === installationId);
    if (!found) return { ok: false, reason: "not_authorized", domain };
    if (found.suspended) return { ok: false, reason: "failed", domain };
    const now = new Date();
    await db.collection(PENDING).updateOne({ userId, organizationId: row.organizationId, websiteDomain: domain }, { $set: { installationId, account: found.account, verifiedAt: now, expiresAt: new Date(now.getTime() + PENDING_MINUTES * 60_000) } }, { upsert: true });
    await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, organizationId: row.organizationId, websiteDomain: domain, action: "integration.github_app.installation_verified", installationId, createdAt: now });
    return { ok: true, domain, organizationId: row.organizationId };
  } catch (error) {
    if (!(error instanceof GithubError)) console.error("GitHub App callback failed:", error);
    return { ok: false, reason: "failed", domain };
  }
}

async function exchangeCode(config: AppConfig, code: string) {
  const sent = { client_id: config.clientId, client_secret: config.clientSecret, code };
  const seam = githubTransport();
  let data: { access_token?: string; error?: string };
  if (seam) data = await seam("POST", "/login/oauth/access_token", sent) as typeof data;
  else {
    let response: Response;
    try { response = await fetch("https://github.com/login/oauth/access_token", { method: "POST", redirect: "manual", signal: AbortSignal.timeout(15_000), headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "SEO-Studio" }, body: JSON.stringify(sent) }); } catch { throw new GithubError("GitHub could not be reached."); }
    data = await response.json().catch(() => ({})) as typeof data;
  }
  if (!data.access_token) throw new GithubError("GitHub did not accept the sign-in.");
  return data.access_token;
}

async function userInstallations(userToken: string) {
  const out: { id: number; account: string; suspended: boolean }[] = [];
  for (let page = 1; page <= 5; page++) {
    const data = await request(userToken, "GET", `/user/installations?per_page=100&page=${page}`) as { installations?: { id: number; account?: { login?: string }; suspended_at?: string | null }[] };
    const items = data.installations ?? [];
    for (const item of items) out.push({ id: Number(item.id), account: item.account?.login ?? "", suspended: Boolean(item.suspended_at) });
    if (items.length < 100) break;
  }
  return out;
}

// ---- choosing the repository ----
/** The installation this user may use for this website: one they just verified, or the one already connected. */
async function usableInstallation(db: Db, site: SiteRef, userId: string) {
  const pending = await db.collection(PENDING).findOne({ userId, ...scope(site), expiresAt: { $gt: new Date() } });
  if (pending) return { installationId: Number(pending.installationId), account: String(pending.account ?? "") };
  const conn = await db.collection(CONNECTIONS).findOne({ ...scope(site), authType: "app", status: { $ne: "disconnected" } });
  return conn?.installationId ? { installationId: Number(conn.installationId), account: String(conn.login ?? "") } : null;
}

export async function pendingInstallation(db: Db, site: SiteRef, userId: string) {
  const found = await db.collection(PENDING).findOne({ userId, ...scope(site), expiresAt: { $gt: new Date() } });
  return found ? { installationId: Number(found.installationId), account: String(found.account ?? "") } : null;
}

type Repo = { full_name: string; default_branch: string; archived?: boolean; disabled?: boolean };

export async function listAppRepos(db: Db, site: SiteRef, userId: string) {
  const inst = await usableInstallation(db, site, userId);
  if (!inst) throw new GithubError("Connect GitHub first: no verified installation was found for you on this website.");
  const token = await installationToken(inst.installationId, null);
  const data = await request(token, "GET", "/installation/repositories?per_page=100") as { repositories?: Repo[] };
  return { account: inst.account, repos: (data.repositories ?? []).filter((r) => !r.archived && !r.disabled).map((r) => ({ repo: r.full_name, branch: r.default_branch })).slice(0, 100) };
}

/** Step 3: the user picks one repository. It must be one the installation really has, and the one saved is the server's copy of its name. */
export async function selectAppRepo(db: Db, site: SiteRef, userId: string, input: { repo?: unknown }) {
  const wanted = typeof input.repo === "string" ? input.repo.trim().toLowerCase() : "";
  const { repos, account } = await listAppRepos(db, site, userId);
  const chosen = repos.find((r) => r.repo.toLowerCase() === wanted);
  if (!chosen) throw new GithubError("That repository is not available to the SEO Studio GitHub App. Choose one from the list, or add it to the app on GitHub.");
  const inst = (await usableInstallation(db, site, userId))!;
  const [, name] = chosen.repo.split("/");
  await installationToken(inst.installationId, name); // proves a repo-limited token with the three permissions can be created
  const now = new Date();
  await db.collection(CONNECTIONS).replaceOne(scope(site), { ...scope(site), ownerId: userId, repo: chosen.repo, branch: chosen.branch, login: account || null, authType: "app", installationId: inst.installationId, status: "connected", connectedBy: userId, connectedAt: now }, { upsert: true });
  await db.collection(PENDING).deleteMany({ userId, ...scope(site) });
  await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, organizationId: site.organizationId, websiteDomain: site.domain, action: "integration.github_app.connected", repo: chosen.repo, installationId: inst.installationId, createdAt: now });
  return { repo: chosen.repo, branch: chosen.branch, login: account || null };
}

// ---- webhooks ----
export function verifyWebhookSignature(raw: Buffer, header: string | null, secret: string | undefined) {
  if (!secret || !header || !header.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const given = Buffer.from(header.slice(7));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

async function disconnectWhere(db: Db, filter: Record<string, unknown>, reason: string) {
  const now = new Date();
  const result = await db.collection(CONNECTIONS).updateMany({ authType: "app", status: { $ne: "disconnected" }, ...filter }, { $set: { status: "disconnected", disconnectedReason: reason, disconnectedAt: now } });
  return result.modifiedCount;
}

/** The app was uninstalled or suspended, or a repository was taken away: the website stops using GitHub until it is connected again. */
export async function handleWebhook(db: Db, event: string, payload: Record<string, unknown>) {
  const action = String(payload.action ?? "");
  const installationId = Number((payload.installation as { id?: unknown } | undefined)?.id);
  if (!Number.isSafeInteger(installationId)) return { handled: false };
  if (event === "installation" && (action === "deleted" || action === "suspend")) {
    clearInstallationTokens();
    const n = await disconnectWhere(db, { installationId }, action === "deleted" ? "The SEO Studio GitHub App was uninstalled. Connect GitHub again." : "The SEO Studio GitHub App was suspended on GitHub. Unsuspend it or connect again.");
    if (action === "deleted") await db.collection(PENDING).deleteMany({ installationId });
    return { handled: true, disconnected: n };
  }
  if (event === "installation" && action === "unsuspend") {
    const n = (await db.collection(CONNECTIONS).updateMany({ authType: "app", installationId, status: "disconnected", disconnectedReason: { $regex: "suspended" } }, { $set: { status: "connected" }, $unset: { disconnectedReason: "", disconnectedAt: "" } })).modifiedCount;
    return { handled: true, restored: n };
  }
  if (event === "installation_repositories" && action === "removed") {
    const removed = ((payload.repositories_removed as { full_name?: string }[] | undefined) ?? []).flatMap((r) => (r.full_name ? [r.full_name] : []));
    if (!removed.length) return { handled: true, disconnected: 0 };
    clearInstallationTokens();
    return { handled: true, disconnected: await disconnectWhere(db, { installationId, repo: { $in: removed } }, "The repository was removed from the SEO Studio GitHub App. Choose a repository again.") };
  }
  return { handled: false };
}
