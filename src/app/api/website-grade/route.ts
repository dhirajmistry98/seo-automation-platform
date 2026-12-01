import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { isSameOriginRequest, readJsonLimited, sameOriginError } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { failure, noStore } from "@/lib/security/site-request";
import { GradeError, gradeSite } from "@/lib/seo/grade-server";
import { normalizeUrl } from "@/lib/seo/page-check";

export const maxDuration = 60;

/** Grades a public website from a sample of its pages. Nothing is saved. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const limit = await consumeRateLimit((await clientPromise).db(), "website-grade", session.user.id, 15, 10 * 60_000);
  if (!limit.allowed) return failure("Too many reports. Please wait a few minutes.", 429, { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = await readJsonLimited<{ url?: unknown; pages?: unknown }>(request, 4_096);
  const url = parsed.ok ? normalizeUrl(parsed.value?.url) : null;
  if (!parsed.ok || !url) return failure("Enter a website address, for example example.com.", 400);
  try {
    return Response.json(await gradeSite(url, Number(parsed.value.pages) || 10), { headers: noStore });
  } catch (error) {
    if (error instanceof GradeError) return failure(error.message, 422);
    console.error("website grade failed", error instanceof Error ? error.message : "unknown");
    return failure("The report could not be created. Please try again.", 502);
  }
}
