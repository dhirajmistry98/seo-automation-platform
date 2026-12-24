import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createHmac, createVerify, randomBytes } from "node:crypto";
import { startDb, seedSite } from "./harness.mjs";
import { setGithubTransport, getConnection, githubStatus, disconnectGithub, ghRequest, GithubError } from "../../src/lib/agent/github.ts";
import { startInstall, completeCallback, listAppRepos, selectAppRepo, appJwt, appConfig, clearInstallationTokens, verifyWebhookSignature, handleWebhook, APP_PERMISSIONS } from "../../src/lib/agent/github-app.ts";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
process.env.AUTH_SECRET = "t".repeat(40);
process.env.WORDPRESS_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
Object.assign(process.env, { GITHUB_APP_ID: "12345", GITHUB_APP_SLUG: "seo-studio-test", GITHUB_APP_CLIENT_ID: "Iv1.test", GITHUB_APP_CLIENT_SECRET: "client-secret-value", GITHUB_APP_PRIVATE_KEY: privateKey.replace(/\n/g, "\\n") });

let env, gh;
before(async () => { env = await startDb(); });
after(async () => { setGithubTransport(null); await env.stop(); });
beforeEach(async () => {
  for (const c of await env.db.listCollections().toArray()) await env.db.collection(c.name).deleteMany({});
  await seedSite(env.db);
  clearInstallationTokens();
  gh = fakeGithub();
});
const site = () => env.db.collection("websites").findOne({ domain: "example.com" });
const stateOf = async (userId = "user-1") => new URL((await startInstall(env.db, await site(), userId)).url).searchParams.get("state");

/** A fake GitHub: user A owns installation 11 (repo acme/site), user B owns installation 22 (repo other/secret). */
function fakeGithub() {
  const st = {
    calls: [], seq: 0, tokens: {}, expired: new Set(), gone: new Set(),
    users: { codeA: { token: "uA", installs: [{ id: 11, account: { login: "acme" } }] }, codeB: { token: "uB", installs: [{ id: 22, account: { login: "other" } }] } },
    repos: { 11: [{ full_name: "acme/site", default_branch: "main" }, { full_name: "acme/old", default_branch: "main", archived: true }], 22: [{ full_name: "other/secret", default_branch: "main" }] },
  };
  setGithubTransport(async (method, path, body, token) => {
    st.calls.push({ method, path, body, token });
    if (path === "/login/oauth/access_token") { const u = st.users[body.code]; return u ? { access_token: u.token } : { error: "bad_verification_code" }; }
    if (path.startsWith("/user/installations")) { const u = Object.values(st.users).find((x) => x.token === token); if (!u) throw new GithubError("bad credentials", 401); return { installations: u.installs }; }
    let m = path.match(/^\/app\/installations\/(\d+)\/access_tokens$/);
    if (m) {
      assert.equal(token.split(".").length, 3, "installation tokens are requested with the app's JWT");
      const id = Number(m[1]);
      if (st.gone.has(id)) throw new GithubError("Not Found", 404);
      if (body.repositories && !st.repos[id].some((r) => r.full_name.split("/")[1] === body.repositories[0])) throw new GithubError("unprocessable", 422);
      const t = `ghs_${++st.seq}`; st.tokens[t] = id;
      return { token: t, expires_at: new Date(Date.now() + 3600_000).toISOString() };
    }
    if (path.startsWith("/installation/repositories")) { assert.ok(st.tokens[token], "repos are listed with an installation token"); return { repositories: st.repos[st.tokens[token]] }; }
    if (path === "/repos/acme/site/git/ref/heads/main") { if (st.expired.has(token)) throw new GithubError("Bad credentials", 401); return { object: { sha: "base" } }; }
    if (method === "POST" && path === "/repos/acme/site/git/refs") return {};
    throw new Error(`unexpected GitHub call ${method} ${path}`);
  });
  return st;
}

async function connectAs(userId, code, installationId) {
  const state = await stateOf(userId);
  return completeCallback(env.db, userId, { state, code, installationId: String(installationId) });
}

test("setup: the app JWT is RS256-signed with the private key and the install URL carries a state", async () => {
  const jwt = appJwt(appConfig());
  const [h, b, s] = jwt.split(".");
  assert.ok(createVerify("RSA-SHA256").update(`${h}.${b}`).verify(publicKey, Buffer.from(s, "base64url")));
  const claims = JSON.parse(Buffer.from(b, "base64url"));
  assert.equal(claims.iss, "12345"); assert.ok(claims.exp - claims.iat <= 600);
  const url = new URL((await startInstall(env.db, await site(), "user-1")).url);
  assert.equal(url.origin + url.pathname, "https://github.com/apps/seo-studio-test/installations/new");
  assert.match(url.searchParams.get("state"), /^[\w-]+\.[\w-]+$/);
});

test("connect: verified installation, repository chosen, only the installation id is stored", async () => {
  const done = await connectAs("user-1", "codeA", 11);
  assert.equal(done.ok, true);
  const { repos } = await listAppRepos(env.db, await site(), "user-1");
  assert.deepEqual(repos.map((r) => r.repo), ["acme/site"], "archived repositories are not offered");
  await selectAppRepo(env.db, await site(), "user-1", { repo: "acme/site" });
  const raw = await env.db.collection("github_connections").findOne({ websiteDomain: "example.com" });
  assert.equal(raw.authType, "app"); assert.equal(raw.installationId, 11);
  assert.equal(raw.tokenEncrypted, undefined);
  assert.ok(!JSON.stringify(raw).includes("ghs_") && !JSON.stringify(raw).includes("uA"), "no access token is saved anywhere on the connection");
  const tokenCall = gh.calls.filter((c) => c.path === "/app/installations/11/access_tokens").pop();
  assert.deepEqual(tokenCall.body, { repositories: ["site"], permissions: APP_PERMISSIONS });
  assert.deepEqual(APP_PERMISSIONS, { contents: "write", pull_requests: "write", metadata: "read" });
  assert.deepEqual(await githubStatus(env.db, await site()), { connected: true, repo: "acme/site", branch: "main", login: "acme", connectedAt: raw.connectedAt, via: "app" });
});

test("security: user A cannot use user B's installation, even by putting its id in the callback URL", async () => {
  const result = await connectAs("user-1", "codeA", 22);
  assert.deepEqual({ ok: result.ok, reason: result.reason }, { ok: false, reason: "not_authorized" });
  assert.equal(await env.db.collection("github_app_pending").countDocuments(), 0);
  await assert.rejects(listAppRepos(env.db, await site(), "user-1"), /Connect GitHub first/);
  assert.equal(await getConnection(env.db, await site()), null);
});

test("security: the state is tied to the user, signed, single use and expires", async () => {
  const state = await stateOf("user-1");
  const stolen = await completeCallback(env.db, "user-2", { state, code: "codeB", installationId: "22" });
  assert.equal(stolen.reason, "invalid_state", "another signed-in user cannot finish this flow");
  const forged = await completeCallback(env.db, "user-1", { state: `${state.split(".")[0]}.AAAA`, code: "codeA", installationId: "11" });
  assert.equal(forged.reason, "invalid_state");
  assert.equal((await completeCallback(env.db, "user-1", { state, code: "codeA", installationId: "11" })).ok, true);
  assert.equal((await completeCallback(env.db, "user-1", { state, code: "codeA", installationId: "11" })).reason, "invalid_state", "a second use fails");
  const late = await stateOf("user-1");
  await env.db.collection("github_app_states").updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await completeCallback(env.db, "user-1", { state: late, code: "codeA", installationId: "11" })).reason, "invalid_state");
});

test("security: another user cannot list or pick repositories from a verified installation", async () => {
  await connectAs("user-1", "codeA", 11);
  await assert.rejects(listAppRepos(env.db, await site(), "user-2"), /Connect GitHub first/);
  await assert.rejects(selectAppRepo(env.db, await site(), "user-2", { repo: "acme/site" }), /Connect GitHub first/);
  await assert.rejects(selectAppRepo(env.db, await site(), "user-1", { repo: "other/secret" }), /not available/);
});

test("denied access: cancelling on GitHub, a missing code or a bad code connects nothing", async () => {
  let state = await stateOf();
  assert.equal((await completeCallback(env.db, "user-1", { state, error: "access_denied", installationId: "11" })).reason, "denied");
  state = await stateOf();
  assert.equal((await completeCallback(env.db, "user-1", { state, installationId: "11" })).reason, "denied");
  assert.equal((await connectAs("user-1", "wrong-code", 11)).reason, "failed");
  assert.equal(await env.db.collection("github_app_pending").countDocuments(), 0);
  assert.equal(await getConnection(env.db, await site()), null);
});

test("removed repository: the app no longer reaches it, so using it fails clearly and the webhook disconnects the site", async () => {
  await connectAs("user-1", "codeA", 11);
  await selectAppRepo(env.db, await site(), "user-1", { repo: "acme/site" });
  clearInstallationTokens();
  gh.repos[11] = [];
  const conn = await getConnection(env.db, await site());
  await assert.rejects(ghRequest(conn, "GET", "/repos/acme/site/git/ref/heads/main"), /no longer available to the SEO Studio GitHub App/);
  gh.repos[11] = [{ full_name: "acme/site", default_branch: "main" }];
  const out = await handleWebhook(env.db, "installation_repositories", { action: "removed", installation: { id: 11 }, repositories_removed: [{ full_name: "acme/site" }] });
  assert.equal(out.disconnected, 1);
  assert.equal(await getConnection(env.db, await site()), null);
  const status = await githubStatus(env.db, await site());
  assert.equal(status.connected, false); assert.match(status.reason, /repository was removed/i);
});

test("expired token: a token GitHub rejects is replaced once and the call succeeds; a second failure is reported", async () => {
  await connectAs("user-1", "codeA", 11);
  await selectAppRepo(env.db, await site(), "user-1", { repo: "acme/site" });
  const conn = await getConnection(env.db, await site());
  const first = await ghRequest(conn, "GET", "/repos/acme/site/git/ref/heads/main");
  assert.equal(first.object.sha, "base");
  const minted = gh.seq;
  for (const t of Object.keys(gh.tokens)) gh.expired.add(t); // everything minted so far has now expired
  const second = await ghRequest(conn, "GET", "/repos/acme/site/git/ref/heads/main");
  assert.equal(second.object.sha, "base");
  assert.equal(gh.seq, minted + 1, "exactly one fresh token was created");
  gh.expired.add(`ghs_${gh.seq + 1}`);
  gh.expired.add(`ghs_${gh.seq}`);
  await assert.rejects(ghRequest(conn, "GET", "/repos/acme/site/git/ref/heads/main"), /Bad credentials/);
});

test("uninstalled app: tokens cannot be created and the connection explains why", async () => {
  await connectAs("user-1", "codeA", 11);
  await selectAppRepo(env.db, await site(), "user-1", { repo: "acme/site" });
  clearInstallationTokens(); gh.gone.add(11);
  await assert.rejects(ghRequest(await getConnection(env.db, await site()), "GET", "/repos/acme/site/git/ref/heads/main"), /no longer installed/);
});

test("webhooks: signatures are verified; uninstall and suspend disconnect, unsuspend restores", async () => {
  const body = Buffer.from('{"action":"deleted"}');
  const good = "sha256=" + createHmac("sha256", "whsec").update(body).digest("hex");
  assert.equal(verifyWebhookSignature(body, good, "whsec"), true);
  assert.equal(verifyWebhookSignature(body, good, "other"), false);
  assert.equal(verifyWebhookSignature(Buffer.from('{"action":"deleted","x":1}'), good, "whsec"), false);
  assert.equal(verifyWebhookSignature(body, null, "whsec"), false);
  assert.equal(verifyWebhookSignature(body, good, undefined), false);
  await connectAs("user-1", "codeA", 11);
  await selectAppRepo(env.db, await site(), "user-1", { repo: "acme/site" });
  await handleWebhook(env.db, "installation", { action: "suspend", installation: { id: 11 } });
  assert.equal(await getConnection(env.db, await site()), null);
  await handleWebhook(env.db, "installation", { action: "unsuspend", installation: { id: 11 } });
  assert.equal((await getConnection(env.db, await site())).repo, "acme/site");
  await handleWebhook(env.db, "installation", { action: "deleted", installation: { id: 11 } });
  assert.equal(await getConnection(env.db, await site()), null);
  assert.equal((await handleWebhook(env.db, "installation", { action: "deleted", installation: { id: 999 } })).disconnected, 0, "other installations are untouched");
});

test("safety: SEO Studio can only create its own branch and open a pull request, never push to the default branch or merge", async () => {
  await connectAs("user-1", "codeA", 11);
  await selectAppRepo(env.db, await site(), "user-1", { repo: "acme/site" });
  const conn = await getConnection(env.db, await site());
  await assert.rejects(ghRequest(conn, "PUT", "/repos/acme/site/contents/app/page.tsx", { branch: "main", content: "x", message: "m" }), /blocked/);
  await assert.rejects(ghRequest(conn, "POST", "/repos/acme/site/git/refs", { ref: "refs/heads/main", sha: "x" }), /blocked/);
  await assert.rejects(ghRequest(conn, "PUT", "/repos/acme/site/pulls/1/merge", {}), /blocked/);
  await assert.rejects(ghRequest(conn, "DELETE", "/repos/acme/site/git/refs/heads/main"), /blocked/);
  await assert.rejects(ghRequest(conn, "PATCH", "/repos/acme/site", {}), /blocked/);
  await ghRequest(conn, "POST", "/repos/acme/site/git/refs", { ref: "refs/heads/seo-studio/title-1", sha: "base" });
});

test("disconnect: removes the saved connection and installation id", async () => {
  await connectAs("user-1", "codeA", 11);
  await selectAppRepo(env.db, await site(), "user-1", { repo: "acme/site" });
  await disconnectGithub(env.db, await site(), "user-1");
  assert.equal(await env.db.collection("github_connections").countDocuments(), 0);
  assert.deepEqual(await githubStatus(env.db, await site()), { connected: false });
});
