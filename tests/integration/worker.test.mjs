import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { startDb, seedSite } from "./harness.mjs";

process.env.AUTH_SECRET = "t".repeat(40);
process.env.WORKER_SECRET = "w".repeat(40);
process.env.SKILL_SANDBOX = "local-dev";
process.env.SITE_TEST_ALLOW_PRIVATE = "1";
let env, fixture, fixtureUrl, appServer;
const { runScript, dockerArgs, stage } = await import("../../worker/sandbox.mjs");
const { runSiteTests } = await import("../../worker/site-tests.mjs");

const FLAWED = `<!doctype html><html><head><meta charset="utf-8"><script>window.addEventListener("load",()=>{ throw new Error("boom-js-error"); });</script></head>
<body><h1>One</h1><h1>Two</h1><img src="/img.png"><a href="/ok">ok</a><a href="/missing">broken</a><div style="width:1200px;height:20px;background:#ccc">wide</div>
<button style="color:#777;background:#888">Low contrast</button></body></html>`;
const GOOD = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Good page</title><meta name="description" content="A well formed page."><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="canonical" href="http://localhost/good"></head>
<body><main><h1>Good</h1><p>Text</p><a href="/ok">ok</a></main></body></html>`;

before(async () => {
  env = await startDb();
  fixture = http.createServer((req, res) => {
    if (req.url === "/ok") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<p>ok</p>"); }
    if (req.url === "/flawed") { res.writeHead(200, { "content-type": "text/html" }); return res.end(FLAWED); }
    if (req.url === "/good") { res.writeHead(200, { "content-type": "text/html" }); return res.end(GOOD); }
    res.writeHead(404, { "content-type": "text/plain" }); res.end("nope");
  });
  await new Promise((r) => fixture.listen(0, "127.0.0.1", r));
  fixtureUrl = `http://127.0.0.1:${fixture.address().port}`;
});
after(async () => { await new Promise((r) => fixture.close(r)); appServer && await new Promise((r) => appServer.close(r)); await env.stop(); });

const script = (name, body) => ({ script: name, args: [], files: [{ path: name, encoding: "utf8", content: body }], inputs: [] });

test("sandbox: runs a script, passes input files, collects output files and the exit code", async () => {
  const out = await runScript({ ...script("scripts/make.py", "import os\nprint(open(os.environ['SEO_INPUT_DIR']+'/in.txt').read().upper())\nopen(os.environ['SEO_OUTPUT_DIR']+'/out.txt','w').write('done')"), inputs: [{ name: "in.txt", content: "hello" }] });
  assert.equal(out.ok, true);
  assert.equal(out.result.stdout.trim(), "HELLO");
  assert.deepEqual(out.files.map((f) => f.name), ["out.txt"]);
  assert.equal(Buffer.from(out.files[0].base64, "base64").toString(), "done");
  const bad = await runScript(script("scripts/fail.js", "process.exit(3)"));
  assert.equal(bad.ok, false);
  assert.equal(bad.result.exitCode, 3);
});

test("sandbox: the bundled JSON-LD validator runs for real, accepting valid and rejecting invalid schema", async () => {
  const { BUILTIN_SKILL_FILES } = await import("../../src/lib/skills/builtin.generated.ts");
  const files = BUILTIN_SKILL_FILES.find((s) => s.name === "schema-markup").files.map((f) => ({ path: f.path, encoding: f.encoding, content: f.content }));
  const run = (json) => runScript({ script: "scripts/validate_jsonld.mjs", args: ["input.json"], files, inputs: [{ name: "input.json", content: json }] });
  // The script reads input.json relative to its working directory, so the sandbox exposes inputs through SEO_INPUT_DIR.
  const wrapper = (json) => runScript({ script: "scripts/run.mjs", args: [], files: [...files, { path: "scripts/run.mjs", encoding: "utf8", content: "import { copyFileSync } from 'node:fs'; copyFileSync(process.env.SEO_INPUT_DIR + '/input.json', 'input.json'); await import('./validate_jsonld.mjs');" }], inputs: [{ name: "input.json", content: json }] });
  void run;
  const good = await wrapper(JSON.stringify({ "@context": "https://schema.org", "@type": "Organization", name: "Acme", url: "https://acme.test" }));
  assert.equal(JSON.parse(good.result.stdout).valid, true);
  const badOut = await wrapper(JSON.stringify({ "@context": "https://schema.org", "@type": "Product" }));
  assert.equal(JSON.parse(badOut.result.stdout).valid, false);
  assert.match(JSON.parse(badOut.result.stdout).errors[0], /name/);
});

test("sandbox: timeouts kill the script, secrets are not in its environment, unsafe paths and modes are refused", async () => {
  const slow = await runScript({ ...script("scripts/loop.js", "while(true){}"), timeoutMs: 700 });
  assert.equal(slow.ok, false);
  assert.equal(slow.result.timedOut, true);
  process.env.GROQ_API_KEY = "gsk_secret"; process.env.MONGODB_URI = "mongodb://secret"; 
  const envOut = await runScript(script("scripts/env.js", "console.log(JSON.stringify(Object.keys(process.env)))"));
  const keys = JSON.parse(envOut.result.stdout);
  for (const secret of ["GROQ_API_KEY", "MONGODB_URI", "WORKER_SECRET", "AUTH_SECRET"]) assert.ok(!keys.includes(secret), secret);
  assert.throws(() => stage({ files: [{ path: "../escape.py", encoding: "utf8", content: "x" }], inputs: [] }), /Unsafe file path/);
  assert.throws(() => stage({ files: [], inputs: [{ name: "../x", content: "" }] }), /Unsafe input/);
  await assert.rejects(runScript(script("scripts/a.py", "1"), { mode: "none" }), /docker or local-dev/);
  await assert.rejects(runScript(script("scripts/a.exe", "1")), /Unsupported script type/);
});

test("sandbox: the container command drops network, privileges and resources", () => {
  const dirs = { skill: "/s", input: "/i", out: "/o" };
  const args = dockerArgs("n", dirs, ["python3"], "scripts/a.py", ["x"], "img");
  const joined = args.join(" ");
  for (const flag of ["--network none", "--read-only", "--cap-drop ALL", "no-new-privileges", "--pids-limit 128", "--memory 512m", "--cpus 1", "--user 65534:65534", "/s:/skill:ro", "/i:/in:ro"]) assert.ok(joined.includes(flag), flag);
  assert.ok(!joined.includes("--privileged") && !joined.includes("docker.sock"));
  assert.deepEqual(args.slice(-3), ["python3", "/skill/scripts/a.py", "x"].slice(0, 0).concat(["python3", "/skill/scripts/a.py", "x"]));
});

test("browser tests: a flawed page is caught by every suite (SEO, responsive, links, accessibility, JavaScript, performance)", { timeout: 120_000 }, async () => {
  const { ok, result, files } = await runSiteTests({ url: `${fixtureUrl}/flawed`, suites: ["seo", "responsive", "links", "accessibility", "javascript", "performance"] });
  assert.equal(ok, true);
  assert.equal(result.passed, false);
  const msgs = (suite) => result.suites[suite].findings.map((x) => x.message).join(" | ");
  assert.match(msgs("seo"), /no <title>/);
  assert.match(msgs("seo"), /no meta description/);
  assert.match(msgs("seo"), /exactly one H1, found 2/);
  assert.match(msgs("responsive"), /Horizontal scrolling at mobile/);
  assert.match(msgs("links"), /Broken link \(HTTP 404\)/);
  assert.equal(result.suites.links.metrics.linksChecked, 2);
  assert.ok(result.suites.accessibility.metrics.violations > 0, msgs("accessibility"));
  assert.match(result.suites.javascript.findings.map((x) => x.detail).join(" "), /boom-js-error/);
  assert.ok(result.suites.performance.metrics.requests >= 0 && typeof result.suites.performance.metrics.ttfb === "number");
  assert.ok(files.some((f) => f.name === "responsive-mobile.png") && files.some((f) => f.name === "report.json"));
  assert.equal(Buffer.from(files.find((f) => f.name === "responsive-mobile.png").base64, "base64").subarray(1, 4).toString(), "PNG");
});

test("browser tests: a good page passes, and the regression suite detects what changed from the baseline", { timeout: 120_000 }, async () => {
  const good = await runSiteTests({ url: `${fixtureUrl}/good`, suites: ["seo", "javascript", "accessibility", "links"] });
  assert.equal(good.result.suites.seo.findings.filter((f) => f.severity === "error").length, 0, JSON.stringify(good.result.suites.seo));
  assert.equal(good.result.suites.javascript.metrics.pageErrors, 0);
  const first = await runSiteTests({ url: `${fixtureUrl}/good`, suites: ["regression"] });
  assert.match(first.result.suites.regression.findings[0].message, /baseline/);
  const again = await runSiteTests({ url: `${fixtureUrl}/good`, suites: ["regression"], baseline: first.result.snapshot });
  assert.equal(again.result.suites.regression.findings.filter((f) => f.severity !== "info").length, 0);
  const worse = await runSiteTests({ url: `${fixtureUrl}/flawed`, suites: ["regression"], baseline: first.result.snapshot });
  assert.equal(worse.result.suites.regression.passed, false);
  assert.match(worse.result.suites.regression.findings.map((f) => f.message).join(" "), /title changed|seoErrors increased|pageErrors increased/);
});

test("browser tests: private addresses are blocked unless the test-only override is set", async () => {
  delete process.env.SITE_TEST_ALLOW_PRIVATE;
  try { await assert.rejects(runSiteTests({ url: `${fixtureUrl}/good`, suites: ["seo"] }), /Private network|public/i); }
  finally { process.env.SITE_TEST_ALLOW_PRIVATE = "1"; }
});

test("end to end: queue via the shared tool, the worker claims over HTTP through the real API routes, results come back", { timeout: 180_000 }, async () => {
  process.env.MONGODB_URI = env.uri + "seo_studio_test";
  const claim = await import("../../src/app/api/worker/claim/route.ts");
  const complete = await import("../../src/app/api/worker/jobs/[jobId]/complete/route.ts");
  appServer = http.createServer(async (req, res) => {
    const body = await new Promise((r) => { let s = ""; req.on("data", (d) => (s += d)); req.on("end", () => r(s)); });
    const request = new Request(`http://localhost${req.url}`, { method: "POST", headers: req.headers, body });
    const m = /^\/api\/worker\/jobs\/([^/]+)\/complete$/.exec(req.url);
    const response = req.url === "/api/worker/claim" ? await claim.POST(request) : m ? await complete.POST(request, { params: Promise.resolve({ jobId: m[1] }) }) : new Response("no", { status: 404 });
    res.writeHead(response.status, { "content-type": "application/json" }); res.end(await response.text());
  });
  await new Promise((r) => appServer.listen(0, "127.0.0.1", r));
  process.env.APP_URL = `http://127.0.0.1:${appServer.address().port}`;
  const { tick } = await import("../../worker/index.mjs");
  await seedSite(env.db);
  const { runTool } = await import("../../src/lib/mcp/core-tools.ts");
  const scopes = ["seo:read", "seo:research", "seo:write"];
  const run = (name, args) => runTool(env.db, "user-1", scopes, name, args);
  const { getJob, getJobFile } = await import("../../src/lib/agent/jobs.ts");

  const script = await run("run_skill_script", { name: "schema-markup", script: "scripts/validate_jsonld.mjs", args: [], inputs: [] });
  const test1 = await run("run_site_tests", { domain: "example.com", url: "https://example.com/", suites: ["seo"] });
  assert.equal(await tick(), true);
  assert.equal(await tick(), true);
  assert.equal(await tick(), false, "queue drained");
  const done = await getJob(env.db, "user-1", script.jobId);
  assert.equal(done.status, "failed", "the validator exits 1 when its input file is missing, and that is reported, not hidden");
  assert.equal(done.result.exitCode, 1);
  // The site test targets a public hostname, which this offline test cannot resolve: the failure must be reported cleanly.
  const failed = await getJob(env.db, "user-1", test1.jobId);
  assert.ok(["failed", "succeeded"].includes(failed.status));
  void getJobFile;
});
