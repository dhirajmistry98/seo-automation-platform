import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { normalizeUrl, runPageCheck } from "@/lib/seo/page-check";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { isSameOriginRequest, readJsonLimited, sameOriginError } from "@/lib/security/request";

export const maxDuration = 60;

const noStore = { "Cache-Control": "no-store" };
const fail = (message: string, status = 400, headers: Record<string, string> = {}) => NextResponse.json({ error: message }, { status, headers: { ...noStore, ...headers } });

/** Live single-page SEO and AI-search readiness check for signed-in workspace members. Every result is fetched now. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const session = await auth();
  if (!session?.user?.id) return fail("Sign in to use the SEO checker.", 401);
  const parsed = await readJsonLimited<{ url?: unknown }>(request, 4_096);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const url = normalizeUrl(parsed.value.url);
  if (!url) return fail("Enter a valid page address, for example example.com.");

  const db = (await clientPromise).db();
  const limit = await consumeRateLimit(db, "seo-check-user", session.user.id, 30, 60 * 60_000);
  if (!limit.allowed) return fail(`You have run 30 checks this hour. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`, 429, { "Retry-After": String(limit.retryAfterSeconds) });

  const check = await runPageCheck(url);
  return check.ok ? NextResponse.json(check.result, { headers: noStore }) : fail(check.error, check.status);
}
