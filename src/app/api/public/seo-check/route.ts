import clientPromise from "@/lib/mongodb";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { isSameOriginRequest, readJsonLimited, requestClientIp, sameOriginError } from "@/lib/security/request";
import { failure, noStore } from "@/lib/security/site-request";
import { normalizeUrl, runPageCheck } from "@/lib/seo/page-check";

export const maxDuration = 60;
const HOUR = 60 * 60_000;
const PER_VISITOR = 5, EVERYONE = 100;

/** The free checker: no sign-in, so it is limited per visitor and across all visitors. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const parsed = await readJsonLimited<{ url?: unknown }>(request, 4_096);
  if (!parsed.ok) return failure("Invalid request.", parsed.status);
  const url = normalizeUrl(parsed.value?.url);
  if (!url) return failure("Enter a valid page address, for example example.com.", 400);
  try {
    const db = (await clientPromise).db();
    // Without a trusted client-IP header every visitor looks the same, so only the shared limit can apply.
    const ip = requestClientIp(request);
    const limits: Array<[string, string, number]> = [...(ip === "unknown" ? [] : [["seo-check-public-ip", ip, PER_VISITOR] as [string, string, number]]), ["seo-check-public-all", "all", EVERYONE]];
    for (const [scope, identity, max] of limits) {
      const limit = await consumeRateLimit(db, scope, identity, max, HOUR);
      if (!limit.allowed) return failure(`The free checker is at its hourly limit. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes, or sign in.`, 429, { "Retry-After": String(limit.retryAfterSeconds) });
    }
  } catch {
    return failure("The free checker is unavailable right now.", 503);
  }
  const check = await runPageCheck(url);
  return check.ok ? Response.json(check.result, { headers: noStore }) : failure(check.error, check.status);
}
