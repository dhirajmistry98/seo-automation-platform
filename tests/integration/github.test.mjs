import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startDb, seedSite } from "./harness.mjs";
import { runTool } from "../../src/lib/mcp/core-tools.ts";
import { approveProposal, applyProposal, getProposalDoc, syncPullRequests } from "../../src/lib/agent/proposals.ts";
import { applyMany, resolutionStatus } from "../../src/lib/agent/resolution.ts";
import { connectGithub, disconnectGithub, githubStatus, getConnection, setGithubTransport, GithubError } from "../../src/lib/agent/github.ts";

process.env.WORDPRESS_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.AUTH_SECRET = "t".repeat(40);
process.env.WORKER_SECRET = "w".repeat(40);
const SCOPES = ["seo:read", "seo:research", "seo:write"];
const TOKEN = "github_pat_" + "a1B2c3D4".repeat(5);
let env;
before(async () => { env = await startDb(); });
after(async () => { setGithubTransport(null); await env.stop(); });
beforeEach(async () => {
  for (const c of await env.db.listCollections().toArray()) await env.db.collection(c.name).deleteMany({});
  await seedSite(env.db);
});
const call = (name, args, userId = "user-1") => runTool(env.db, userId, SCOPES, name, args);
const site = () => env.db.collection("websites").findOne({ domain: "example.com" });

const PAGE = `export default function About() {\n  return (\n    <main>\n      <h1>We are a family run studio that has been building furniture for more than seventy years</h1>\n      <p>Hello</p>\n    </main>\n  );\n}\n`;
const H1 = "We are a family run studio that has been building furniture for more than seventy years";

/** A fake GitHub with the same shapes as the REST API. */
function fakeGithub(files = { "app/about/page.tsx": PAGE, "app/page.tsx": "export default function Home() { return <h1>Home</h1>; }\n", ".env": "SECRET=1\n", "node_modules/x/index.js": "x" }) {
  const state = { files: { ...files }, branches: { main: "base1" }, branchFiles: {}, prs: [], calls: [], permissions: { push: true }, prState: { state: "open", merged: false } };
  const b64 = (t) => Buffer.from(t).toString("base64");
  setGithubTransport(async (method, path, body) => {
    state.calls.push(`${method} ${path}`);
    const url = new URL("https://x" + path); const p = url.pathname;
    if (p === "/repos/acme/site") return { full_name: "acme/site", default_branch: "main", permissions: state.permissions };
    if (p === "/repos/acme/site/branches/main") return {};
    if (p === "/user") return { login: "dev-user" };
    if (p.endsWith("/git/trees/main")) return { tree: Object.entries(state.files).map(([path, c]) => ({ path, type: "blob", size: c.length })), truncated: false };
    if (p === "/search/code") { const q = decodeURIComponent(url.searchParams.get("q")); const text = q.match(/"(.*)"/)?.[1] ?? ""; return { items: Object.entries(state.files).filter(([, c]) => c.includes(text)).map(([path]) => ({ path })) }; }
    if (method === "GET" && p.startsWith("/repos/acme/site/contents/")) { const f = decodeURIComponent(p.replace("/repos/acme/site/contents/", "")); if (!(f in state.files)) throw new GithubError("GitHub could not find this repository or file, or the token does not have access to it."); return { type: "file", size: state.files[f].length, encoding: "base64", content: b64(state.files[f]), sha: "sha-" + f }; }
    if (p === "/repos/acme/site/git/ref/heads/main") return { object: { sha: state.branches.main } };
    if (method === "POST" && p === "/repos/acme/site/git/refs") { state.branches[body.ref.replace("refs/heads/", "")] = body.sha; return {}; }
    if (method === "PUT" && p.startsWith("/repos/acme/site/contents/")) { const f = decodeURIComponent(p.replace("/repos/acme/site/contents/", "")); assert.notEqual(body.branch, "main", "never writes to the default branch"); state.branchFiles[body.branch] = { ...(state.branchFiles[body.branch] ?? {}), [f]: Buffer.from(body.content, "base64").toString("utf8") }; return {}; }
    if (method === "POST" && p === "/repos/acme/site/pulls") { assert.notEqual(body.head, body.base); state.prs.push(body); return { html_url: `https://github.com/acme/site/pull/${state.prs.length}`, number: state.prs.length }; }
    if (method === "GET" && /\/pulls\/\d+$/.test(p)) return state.prState;
    if (method === "DELETE") { delete state.branches[p.split("/heads/")[1]]; return {}; }
    throw new Error("unexpected GitHub call " + method + " " + path);
  });
  return state;
}
async function connect() { const s = await site(); return connectGithub(env.db, s, "user-1", { repo: "https://github.com/acme/site.git", token: TOKEN }); }
const propose = (extra = {}) => call("propose_change", { domain: "example.com", method: "code", kind: "heading", target: { url: "https://example.com/about", file: "app/about/page.tsx" }, edits: [{ find: `<h1>${H1}</h1>`, replace: "<h1>Family-run furniture studio since 1950</h1>" }], rationale: "The H1 is 90 characters; shorten it to under 60.", issueRuleId: "headings.h1_long", ...extra });

test("connect: a good token is checked against the repository, stored encrypted, and never returned", async () => {
  const gh = fakeGithub();
  const out = await connect();
  assert.deepEqual([out.repo, out.branch, out.login], ["acme/site", "main", "dev-user"]);
  const doc = await getConnection(env.db, await site());
  assert.ok(doc.tokenEncrypted && !doc.tokenEncrypted.includes(TOKEN) && !JSON.stringify(doc).includes("a1B2c3D4"), "token is stored encrypted only");
  assert.equal(JSON.stringify(await githubStatus(env.db, await site())).includes("tokenEncrypted"), false);
  assert.ok(gh.calls.includes("GET /repos/acme/site"));
  assert.equal((await call("get_wordpress_status", { domain: "example.com" })).github.repo, "acme/site");
  await disconnectGithub(env.db, await site(), "user-1");
  assert.equal((await githubStatus(env.db, await site())).connected, false);
});

test("connect: bad input is refused before anything is saved", async () => {
  const gh = fakeGithub();
  const s = await site();
  await assert.rejects(connectGithub(env.db, s, "user-1", { repo: "not a repo", token: TOKEN }), /owner\/name/);
  await assert.rejects(connectGithub(env.db, s, "user-1", { repo: "acme/site", token: "short" }), /access token/);
  await assert.rejects(connectGithub(env.db, s, "user-1", { repo: "acme/site", token: "x".repeat(30) + " bad" }), /access token/);
  gh.permissions = { push: false };
  await assert.rejects(connectGithub(env.db, s, "user-1", { repo: "acme/site", token: TOKEN }), /cannot write/);
  assert.equal(await getConnection(env.db, s), null);
});

test("repo tools: find by path and by text, read only the lines needed, and never touch secrets or build folders", async () => {
  fakeGithub(); await connect();
  const found = await call("find_repo_files", { domain: "example.com", query: "about page", text: H1.slice(0, 60) });
  assert.equal(found.pathMatches[0], "app/about/page.tsx", "the best match comes first");
  assert.deepEqual(found.contentMatches, ["app/about/page.tsx"]);
  const all = await call("find_repo_files", { domain: "example.com" });
  assert.ok(!JSON.stringify(all).includes(".env") && !JSON.stringify(all).includes("node_modules"));
  const read = await call("read_repo_file", { domain: "example.com", path: "app/about/page.tsx", around: "family run" });
  assert.match(read.lines, /4: {7}<h1>We are a family run studio/);
  assert.equal(read.matched, true);
  for (const path of [".env", "../etc/passwd", "/etc/passwd", "node_modules/x/index.js", "app/../.env", "package-lock.json"]) await assert.rejects(call("read_repo_file", { domain: "example.com", path }), /cannot be read/, path);
});

test("repo tools: another user cannot use this website's repository, and nothing works before GitHub is connected", async () => {
  fakeGithub();
  await assert.rejects(call("find_repo_files", { domain: "example.com" }), /not connected/i);
  await connect();
  await assert.rejects(call("find_repo_files", { domain: "example.com" }, "intruder"), /not found|permission/i);
  await assert.rejects(call("read_repo_file", { domain: "example.com", path: "app/page.tsx" }, "intruder"), /not found|permission/i);
});

test("code fix: the preview is checked against the real file, then approval opens a pull request and never touches the main branch", async () => {
  const gh = fakeGithub(); await connect();
  const out = await propose();
  assert.equal(out.codeAccess, "github");
  const s = await site();
  const doc = await getProposalDoc(env.db, s, out.proposal.proposalId);
  assert.equal(doc.codeVia, "github");
  assert.equal(doc.before, `<h1>${H1}</h1>`);
  assert.equal(doc.after, "<h1>Family-run furniture studio since 1950</h1>");
  assert.equal(gh.prs.length, 0, "proposing opens nothing");
  await assert.rejects(applyProposal(env.db, s, out.proposal.proposalId, "user-1"), /Approve this change/);
  await approveProposal(env.db, s, out.proposal.proposalId, "user-1");
  const applied = await applyProposal(env.db, s, out.proposal.proposalId, "user-1");
  assert.equal(applied.pullRequestUrl, "https://github.com/acme/site/pull/1");
  const after = await getProposalDoc(env.db, s, out.proposal.proposalId);
  assert.equal(after.status, "pr_open");
  assert.equal(after.pullRequestUrl, applied.pullRequestUrl);
  const [branch] = Object.keys(gh.branchFiles);
  assert.match(branch, /^seo-studio\/heading-/);
  assert.match(gh.branchFiles[branch]["app/about/page.tsx"], /<h1>Family-run furniture studio since 1950<\/h1>\n      <p>Hello<\/p>/);
  assert.equal(gh.files["app/about/page.tsx"], PAGE, "the main branch is untouched");
  assert.match(gh.prs[0].body, /shorten it to under 60/);
  assert.match(gh.prs[0].body, /Nothing changes on the live site until you merge/);
  assert.equal(gh.prs[0].base, "main");
});

test("code fix: edits that do not match the real file are refused at proposal time", async () => {
  fakeGithub(); await connect();
  await assert.rejects(propose({ edits: [{ find: "<h1>Not in the file</h1>", replace: "x" }] }), /not found in the current content/);
  await assert.rejects(propose({ edits: [{ find: "<", replace: "x" }] }), /more than once/);
  await assert.rejects(propose({ target: { url: "https://example.com/about", file: ".env" } }), /cannot be read/);
  await assert.rejects(propose({ edits: undefined }), /target\.file.*edits|edits.*target\.file/s);
});

test("code fix: files saved with Windows line endings still match", async () => {
  fakeGithub({ "app/about/page.tsx": PAGE.replace(/\n/g, "\r\n") }); await connect();
  const out = await propose({ edits: [{ find: "<main>\n      <h1>", replace: "<main>\n      <h1 id=\"top\">" }, { find: H1, replace: "Short" }] });
  assert.equal(out.codeAccess, "github");
});

test("code fix: a file that changed after the preview fails safely and can be proposed again", async () => {
  const gh = fakeGithub(); await connect();
  const s = await site();
  const out = await propose();
  await approveProposal(env.db, s, out.proposal.proposalId, "user-1");
  gh.files["app/about/page.tsx"] = PAGE + "// edited by someone else\n";
  await assert.rejects(applyProposal(env.db, s, out.proposal.proposalId, "user-1"), /changed on GitHub/);
  assert.equal((await getProposalDoc(env.db, s, out.proposal.proposalId)).status, "failed");
  assert.equal(gh.prs.length, 0);
  assert.deepEqual(Object.keys(gh.branches), ["main"], "no stray branch is left behind");
});

test("code fix: if the commit fails after the branch is created, the branch is removed", async () => {
  const gh = fakeGithub(); await connect();
  const s = await site();
  const out = await propose();
  await approveProposal(env.db, s, out.proposal.proposalId, "user-1");
  const original = globalThis.__seoStudioGithubTransport;
  setGithubTransport(async (method, path, body) => { if (method === "PUT") throw new GithubError("GitHub could not find this repository or file, or the token does not have access to it."); return original(method, path, body); });
  await assert.rejects(applyProposal(env.db, s, out.proposal.proposalId, "user-1"), /token does not have access/);
  assert.deepEqual(Object.keys(gh.branches), ["main"]);
  assert.equal((await getProposalDoc(env.db, s, out.proposal.proposalId)).status, "failed");
});

test("code fix: without GitHub the agent is told to ask the user to connect, and applying says the same", async () => {
  const out = await call("propose_change", { domain: "example.com", method: "code", kind: "meta_title", target: { url: "https://example.com/a" }, after: "A better title for the page", rationale: "The page has no title tag at all." });
  assert.equal(out.codeAccess, "not_connected");
  assert.match(out.codeAccessNote, /Connections/);
  const s = await site();
  await approveProposal(env.db, s, out.proposal.proposalId, "user-1");
  await assert.rejects(applyProposal(env.db, s, out.proposal.proposalId, "user-1"), /GitHub is not connected/);
  const status = await call("get_wordpress_status", { domain: "example.com" });
  assert.equal(status.canApplyCodeChanges, false);
});

test("pull requests: a merged one marks the change applied, a closed one marks it failed", async () => {
  const gh = fakeGithub(); await connect();
  const s = await site();
  const a = await propose(), b = await propose({ edits: [{ find: "<p>Hello</p>", replace: "<p>Hello there</p>" }] });
  for (const o of [a, b]) { await approveProposal(env.db, s, o.proposal.proposalId, "user-1"); await applyProposal(env.db, s, o.proposal.proposalId, "user-1"); }
  assert.equal(await syncPullRequests(env.db, s, "user-1"), 0, "still open: nothing changes");
  gh.prState = { state: "closed", merged: true };
  assert.equal(await syncPullRequests(env.db, s, "user-1"), 2);
  assert.equal((await getProposalDoc(env.db, s, a.proposal.proposalId)).status, "applied");
  const c = await propose({ edits: [{ find: "<main>", replace: "<main id=\"m\">" }] });
  await approveProposal(env.db, s, c.proposal.proposalId, "user-1"); await applyProposal(env.db, s, c.proposal.proposalId, "user-1");
  gh.prState = { state: "closed", merged: false };
  await syncPullRequests(env.db, s, "user-1");
  const closed = await getProposalDoc(env.db, s, c.proposal.proposalId);
  assert.equal(closed.status, "failed"); assert.match(closed.failure, /closed without being merged/);
});

test("resolve all: approved code fixes become pull requests in bulk, a failure does not stop the rest, and status shows GitHub", async () => {
  const gh = fakeGithub(); await connect();
  const s = await site();
  const a = await propose(), b = await propose({ edits: [{ find: "<p>Hello</p>", replace: "<p>Hi</p>" }] });
  gh.files["app/about/page.tsx"] = PAGE; // unchanged: both fine
  await approveProposal(env.db, s, a.proposal.proposalId, "user-1"); await approveProposal(env.db, s, b.proposal.proposalId, "user-1");
  const checks = [];
  const results = await applyMany(env.db, s, [a.proposal.proposalId, "does-not-exist", b.proposal.proposalId], "user-1", async () => { checks.push(1); return { ok: false, error: "x" }; });
  assert.equal(results.filter((r) => r.pullRequestUrl).length, 2);
  assert.equal(results.find((r) => r.id === "does-not-exist").ok, false);
  assert.equal(checks.length, 0, "a pull request is not live yet, so the live page is not checked");
  const status = await resolutionStatus(env.db, await site());
  assert.equal(status.githubConnected, true);
  assert.equal(status.proposals.pr_open, 2);
});
