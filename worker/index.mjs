// SEO Studio worker: polls the app for queued jobs and runs them. It has no database access; it authenticates to
// the app with WORKER_SECRET and only receives the payload of the job it claims.
import { runScript } from "./sandbox.mjs";
import { runSiteTests } from "./site-tests.mjs";

const APP_URL = (process.env.APP_URL || "").replace(/\/$/, "");
const SECRET = process.env.WORKER_SECRET || "";
const POLL_MS = Number(process.env.WORKER_POLL_MS || 5000);
const TYPES = (process.env.WORKER_JOB_TYPES || "skill_script,site_test").split(",").map((s) => s.trim()).filter(Boolean);

const api = async (path, body) => {
  const res = await fetch(`${APP_URL}${path}`, { method: "POST", headers: { Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  if (!res.ok && res.status !== 409) throw new Error(`${path} returned ${res.status}`);
  return res.json();
};

export async function handle(job) {
  try {
    const out = job.type === "skill_script" ? await runScript(job.payload) : await runSiteTests(job.payload);
    return { ok: out.ok, result: out.result, error: out.error, files: out.files };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message.slice(0, 500) : "The job failed." }; }
}

export async function tick() {
  const { job } = await api("/api/worker/claim", { types: TYPES });
  if (!job) return false;
  const outcome = await handle(job);
  await api(`/api/worker/jobs/${job.jobId}/complete`, { claimToken: job.claimToken, ...outcome });
  return true;
}

export async function main() {
  if (!APP_URL || SECRET.length < 32) { console.error("Set APP_URL and a WORKER_SECRET of at least 32 characters."); process.exit(1); }
  if ((process.env.SKILL_SANDBOX || "docker") === "local-dev") console.warn("WARNING: SKILL_SANDBOX=local-dev runs scripts WITHOUT isolation. Use it for development only.");
  console.log(`worker started: ${TYPES.join(", ")} -> ${APP_URL}`);
  for (;;) {
    try { if (await tick()) continue; } catch (error) { console.error("worker error:", error instanceof Error ? error.message : error); }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
