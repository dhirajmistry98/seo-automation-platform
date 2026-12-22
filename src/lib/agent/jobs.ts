/**
 * Work for the separate worker (sandboxed skill scripts, browser site tests). The Vercel app only queues jobs and reads
 * results; the worker claims them over HTTPS with WORKER_SECRET and never receives database credentials.
 */
import { randomBytes, randomUUID, timingSafeEqual, createHash } from "node:crypto";
import type { Db, Document } from "mongodb";
import { agentJob as machine, transitionFilter } from "@/lib/state-machines";
import { isScriptPath } from "@/lib/skills/bundle";
import type { Skill } from "@/lib/skills/store";

const JOBS = "agent_jobs";
const FILES = "agent_job_files";
export const LEASE_MS = 5 * 60_000;
export const MAX_ATTEMPTS = 3;
export const MAX_OUTPUT_FILES = 10;
export const MAX_OUTPUT_BYTES = 8_000_000;
import { SITE_TEST_SUITES, type SiteTestSuite } from "./tool-defs";
export { SITE_TEST_SUITES };
export type { SiteTestSuite };
export type JobType = "skill_script" | "site_test";

export const workerConfigured = () => Boolean(process.env.WORKER_SECRET && process.env.WORKER_SECRET.length >= 32);

export function workerAuthorized(request: Request) {
  const secret = process.env.WORKER_SECRET || "";
  const given = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") || "")?.[1] ?? "";
  if (secret.length < 32 || !given) return false;
  const a = createHash("sha256").update(secret).digest(), b = createHash("sha256").update(given).digest();
  return timingSafeEqual(a, b);
}

export async function ensureJobIndexes(db: Db) {
  await Promise.all([
    db.collection(JOBS).createIndex({ jobId: 1 }, { unique: true, name: "agent_jobs_id" }),
    db.collection(JOBS).createIndex({ status: 1, createdAt: 1 }, { name: "agent_jobs_queue" }),
    db.collection(JOBS).createIndex({ createdAt: 1 }, { expireAfterSeconds: 30 * 86400, name: "agent_jobs_ttl" }),
    db.collection(FILES).createIndex({ jobId: 1 }, { name: "agent_job_files_job" }),
    db.collection(FILES).createIndex({ createdAt: 1 }, { expireAfterSeconds: 7 * 86400, name: "agent_job_files_ttl" }),
  ]);
}

type Enqueue = { ownerId: string; organizationId?: unknown; websiteDomain?: string; type: JobType; payload: Document };
export async function enqueueJob(db: Db, input: Enqueue) {
  const now = new Date();
  const jobId = randomUUID();
  await db.collection(JOBS).insertOne({ jobId, ownerId: input.ownerId, organizationId: input.organizationId, websiteDomain: input.websiteDomain, type: input.type, payload: input.payload, status: "queued", attempts: 0, createdAt: now, updatedAt: now });
  return jobId;
}

/** Builds the payload for one script run: the skill's files are sent to the worker, which has no database access. */
export function skillScriptPayload(skill: Skill, script: string, args: string[], inputs: { name: string; content: string }[]) {
  if (!isScriptPath(script) || !skill.files.some((file) => file.path === script)) throw new Error(`"${script}" is not a script in skill ${skill.name}. Scripts: ${skill.files.filter((f) => isScriptPath(f.path)).map((f) => f.path).join(", ") || "none"}.`);
  if (args.length > 20 || args.some((arg) => typeof arg !== "string" || arg.length > 500 || arg.includes("\0"))) throw new Error("Pass at most 20 text arguments of up to 500 characters.");
  if (inputs.length > 10 || inputs.some((file) => !/^[A-Za-z0-9._-]{1,80}$/.test(file.name) || file.content.length > 500_000)) throw new Error("Input files need simple names and at most 500,000 characters each.");
  return { skill: skill.name, script, args, inputs, files: skill.files.map((file) => ({ path: file.path, encoding: file.encoding, content: file.content })), timeoutMs: 60_000 };
}

export function siteTestPayload(url: string, suites: SiteTestSuite[], baseline?: unknown) {
  return { url, suites, baseline: baseline ?? null };
}

export async function getJob(db: Db, ownerId: string, jobId: string) {
  const job = await db.collection(JOBS).findOne({ ownerId, jobId }, { projection: { payload: 0 } });
  if (!job) return null;
  const files = await db.collection(FILES).find({ jobId, ownerId }, { projection: { data: 0 } }).toArray();
  const { _id, ownerId: _o, organizationId, ...rest } = job; void _id; void _o; void organizationId;
  return { ...rest, files: files.map((f) => ({ name: f.name, size: f.size, contentType: f.contentType })) };
}

export async function getJobFile(db: Db, ownerId: string, jobId: string, name: string) {
  const file = await db.collection(FILES).findOne({ ownerId, jobId, name });
  if (!file) return null;
  return { name: file.name as string, contentType: file.contentType as string, data: Buffer.from(file.data as string, "base64") };
}

/** Worker side: take the oldest queued job, or one whose lease expired. */
export async function claimJob(db: Db, types: JobType[]) {
  const now = new Date();
  const token = randomBytes(24).toString("base64url");
  const base = { type: { $in: types } };
  const lease = new Date(now.getTime() + LEASE_MS);
  const set = { $set: { status: "running", claimToken: token, leaseExpiresAt: lease, startedAt: now, updatedAt: now }, $inc: { attempts: 1 } };
  const job = (await db.collection(JOBS).findOneAndUpdate({ ...base, ...transitionFilter(machine, "running"), $or: [{ status: "queued" }, { status: "running", leaseExpiresAt: { $lt: now }, attempts: { $lt: MAX_ATTEMPTS } }] }, set, { sort: { createdAt: 1 }, returnDocument: "after" })) as Document | null;
  if (!job) {
    await db.collection(JOBS).updateMany({ ...base, status: "running", leaseExpiresAt: { $lt: now }, attempts: { $gte: MAX_ATTEMPTS } }, { $set: { status: "failed", error: "The worker stopped before finishing this job.", updatedAt: now } });
    return null;
  }
  return { jobId: job.jobId as string, type: job.type as JobType, payload: job.payload as Document, claimToken: token };
}

export type JobFileInput = { name: string; contentType?: string; base64: string };

export async function completeJob(db: Db, jobId: string, claimToken: string, outcome: { ok: boolean; result?: unknown; error?: string; files?: JobFileInput[] }) {
  const job = await db.collection(JOBS).findOne({ jobId, status: "running", claimToken });
  if (!job) return false;
  const now = new Date();
  const files = (outcome.files ?? []).slice(0, MAX_OUTPUT_FILES).filter((f) => /^[A-Za-z0-9._-]{1,100}$/.test(f.name));
  let total = 0;
  for (const file of files) {
    const size = Buffer.from(file.base64, "base64").byteLength;
    total += size;
    if (total > MAX_OUTPUT_BYTES) break;
    await db.collection(FILES).insertOne({ jobId, ownerId: job.ownerId, name: file.name, contentType: /^[\w.+-]+\/[\w.+-]+$/.test(file.contentType ?? "") ? file.contentType : "application/octet-stream", size, data: file.base64, createdAt: now });
  }
  const to = outcome.ok ? "succeeded" : "failed";
  const res = await db.collection(JOBS).updateOne({ jobId, claimToken, ...transitionFilter(machine, to) }, { $set: { status: to, result: outcome.result ?? null, error: outcome.error?.slice(0, 1000), completedAt: now, updatedAt: now }, $unset: { claimToken: "" } });
  return res.matchedCount > 0;
}

