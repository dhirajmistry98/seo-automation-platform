import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";

type GoogleRequestLockDocument = { _id: string; ownerToken?: string; leaseUntil?: Date; nextAllowedAt?: Date };
type LockResult = { acquired: true; token: string } | { acquired: false; retryAfterMs: number };

/** Cross-instance lock for outbound Google API calls, backed by MongoDB. */
export async function acquireGoogleRequestLock(db: Db, key: string, leaseMs: number, minimumIntervalMs: number): Promise<LockResult> {
  const now = new Date();
  const token = randomUUID();
  const collection = db.collection<GoogleRequestLockDocument>("google_api_request_locks");
  try {
    const result = await collection.updateOne(
      {
        _id: key,
        $and: [
          { $or: [{ ownerToken: { $exists: false } }, { leaseUntil: { $lte: now } }, { leaseUntil: { $exists: false } }] },
          { $or: [{ nextAllowedAt: { $exists: false } }, { nextAllowedAt: { $lte: now } }] },
        ],
      },
      { $set: { ownerToken: token, leaseUntil: new Date(now.getTime() + leaseMs), nextAllowedAt: new Date(now.getTime() + minimumIntervalMs) } },
      { upsert: true },
    );
    if (result.modifiedCount === 1 || result.upsertedCount === 1) return { acquired: true, token };
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
  }

  const current = await collection.findOne({ _id: key }, { projection: { leaseUntil: 1, nextAllowedAt: 1 } });
  const leaseUntil = current?.leaseUntil instanceof Date ? current.leaseUntil.getTime() : 0;
  const nextAllowedAt = current?.nextAllowedAt instanceof Date ? current.nextAllowedAt.getTime() : 0;
  return { acquired: false, retryAfterMs: Math.max(1_000, Math.max(leaseUntil, nextAllowedAt) - Date.now()) };
}

export async function releaseGoogleRequestLock(db: Db, key: string, token: string, minimumIntervalMs: number) {
  await db.collection<GoogleRequestLockDocument>("google_api_request_locks").updateOne(
    { _id: key, ownerToken: token },
    { $set: { leaseUntil: new Date(0), nextAllowedAt: new Date(Date.now() + minimumIntervalMs) }, $unset: { ownerToken: "" } },
  );
}
