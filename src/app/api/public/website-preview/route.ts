import { createHash } from "node:crypto";
import type { Db } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { isSameOriginRequest, readJsonLimited, requestClientIp, sameOriginError } from "@/lib/security/request";
import { failure, noStore } from "@/lib/security/site-request";
import { acquireGoogleRequestLock, releaseGoogleRequestLock } from "@/lib/integrations/google-request-lock";
import { normalizeUrl } from "@/lib/seo/page-check";
import { assertPublicUrl } from "@/lib/seo/url-security";
import { captureWebsitePreview } from "@/lib/seo/website-preview";

export const maxDuration = 90;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const cacheIndexes = globalThis as typeof globalThis & { websitePreviewCacheIndex?: Promise<string> };
type CachedPreview = { _id: string; url: string; desktop: string; mobile: string; capturedAt: Date; expiresAt: Date };

async function previewCollection(db: Db) {
  const collection = db.collection<CachedPreview>("public_website_previews");
  if (!cacheIndexes.websitePreviewCacheIndex) cacheIndexes.websitePreviewCacheIndex = collection.createIndex(
    { expiresAt: 1 }, { expireAfterSeconds: 0, name: "website_preview_expiry" },
  ).catch((error) => { cacheIndexes.websitePreviewCacheIndex = undefined; throw error; });
  await cacheIndexes.websitePreviewCacheIndex;
  return collection;
}

/** Captures are loaded after the grade so a slow browser render never delays the SEO findings. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const parsed = await readJsonLimited<{ url?: unknown }>(request, 4_096);
  const url = parsed.ok ? normalizeUrl(parsed.value?.url) : null;
  if (!url) return failure("Enter a public website address.", 400);
  try { await assertPublicUrl(url); } catch { return failure("Only public websites can be previewed.", 422); }

  try {
    const db = (await clientPromise).db();
    const collection = await previewCollection(db);
    const key = createHash("sha256").update(url).digest("hex");
    const cached = await collection.findOne({ _id: key, expiresAt: { $gt: new Date() } });
    if (cached) return Response.json({ desktop: cached.desktop, mobile: cached.mobile, capturedAt: cached.capturedAt, source: "Google PageSpeed Insights" }, { headers: noStore });

    const ip = requestClientIp(request);
    const limits: Array<[string, string, number]> = [
      ...(ip === "unknown" ? [] : [["website-preview-public-ip", ip, 3] as [string, string, number]]),
      ["website-preview-public-all", "all", 60],
    ];
    for (const [scope, identity, maximum] of limits) {
      const limit = await consumeRateLimit(db, scope, identity, maximum, HOUR);
      if (!limit.allowed) return failure("Website previews are at their hourly limit. Try again later.", 429, { "Retry-After": String(limit.retryAfterSeconds) });
    }

    const lockKey = "google:pagespeed:project";
    const requestLock = await acquireGoogleRequestLock(db, lockKey, 95_000, 1_000);
    if (!requestLock.acquired) return failure("A website capture is already running. Try again shortly.", 429, { "Retry-After": String(Math.max(1, Math.ceil(requestLock.retryAfterMs / 1_000))) });
    let desktopResult: PromiseSettledResult<string>;
    let mobileResult: PromiseSettledResult<string>;
    try {
      [desktopResult, mobileResult] = await Promise.allSettled([
        captureWebsitePreview(url, "desktop"),
        captureWebsitePreview(url, "mobile"),
      ]);
    } finally {
      await releaseGoogleRequestLock(db, lockKey, requestLock.token, 1_000).catch(() => undefined);
    }
    const desktop = desktopResult.status === "fulfilled" ? desktopResult.value : null;
    const mobile = mobileResult.status === "fulfilled" ? mobileResult.value : null;
    if (!desktop && !mobile) return failure("Website images could not be captured for this page.", 502);
    const capturedAt = new Date();
    if (desktop && mobile) await collection.replaceOne(
      { _id: key }, { url, desktop, mobile, capturedAt, expiresAt: new Date(capturedAt.getTime() + DAY) }, { upsert: true },
    ).catch(() => undefined);
    return Response.json({ desktop, mobile, capturedAt, source: "Google PageSpeed Insights" }, { headers: noStore });
  } catch {
    return failure("Website images are unavailable right now.", 503);
  }
}
