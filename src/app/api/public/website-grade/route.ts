import clientPromise from "@/lib/mongodb";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { isSameOriginRequest, readJsonLimited, requestClientIp, sameOriginError } from "@/lib/security/request";
import { failure, noStore } from "@/lib/security/site-request";
import { GradeError, gradeSite } from "@/lib/seo/grade-server";
import { normalizeUrl } from "@/lib/seo/page-check";

export const maxDuration = 60;
const HOUR = 60 * 60_000;

/** A small, rate-limited version of the workspace report for homepage visitors. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const parsed = await readJsonLimited<{ url?: unknown; pages?: unknown }>(request, 4_096);
  const input = parsed.ok && parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value) ? parsed.value : null;
  const url = normalizeUrl(input?.url);
  if (!parsed.ok || !url) return failure("Enter a website address, for example example.com.", 400);
  const pages = input?.pages === undefined ? 5 : Number(input.pages);
  if (!Number.isInteger(pages) || pages < 1 || pages > 10) return failure("Choose between 1 and 10 pages.", 400);

  try {
    const db = (await clientPromise).db();
    const ip = requestClientIp(request);
    const limits: Array<[string, string, number]> = [
      ...(ip === "unknown" ? [] : [["website-grade-public-ip", ip, 3] as [string, string, number]]),
      ["website-grade-public-all", "all", 60],
    ];
    for (const [scope, identity, maximum] of limits) {
      const limit = await consumeRateLimit(db, scope, identity, maximum, HOUR);
      if (!limit.allowed) return failure(`The graded report is at its hourly limit. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`, 429, { "Retry-After": String(limit.retryAfterSeconds) });
    }
  } catch {
    return failure("The graded report is unavailable right now.", 503);
  }

  try {
    return Response.json(await gradeSite(url, pages), { headers: noStore });
  } catch (error) {
    if (error instanceof GradeError) return failure(error.message, 422);
    console.error("public website grade failed", error instanceof Error ? error.message : "unknown");
    return failure("The report could not be created. Please try again.", 502);
  }
}
