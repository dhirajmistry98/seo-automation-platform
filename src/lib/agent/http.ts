import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { isSameOriginRequest, sameOriginError } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import type { Site } from "@/lib/agent/proposals";
import { findAccessibleWebsite, type OrganizationPermission } from "@/lib/organizations";

export const noStore = { "Cache-Control": "no-store" };
export const fail = (error: string, status = 400, extra?: Record<string, string>) => NextResponse.json({ error }, { status, headers: { ...noStore, ...extra } });

/** Signed-in, same-origin and rate-limited. Reads (GET) skip the origin check. */
export async function guard(request: Request, bucket: string, limit = 60) {
  if (request.method !== "GET" && !isSameOriginRequest(request)) return { response: sameOriginError() };
  const session = await auth();
  if (!session?.user?.id) return { response: fail("Authentication required.", 401) };
  const db = (await clientPromise).db();
  const rate = await consumeRateLimit(db, `agent:${bucket}`, session.user.id, limit, 60_000);
  if (!rate.allowed) return { response: fail("Too many requests. Please wait a moment.", 429, { "Retry-After": String(rate.retryAfterSeconds) }) };
  return { db, userId: session.user.id };
}

export async function siteOr404(db: Awaited<ReturnType<typeof guard>> extends infer G ? (G extends { db: infer D } ? D : never) : never, userId: string, domain: unknown, permission: OrganizationPermission) {
  const name = typeof domain === "string" ? decodeURIComponent(domain).trim().toLowerCase().slice(0, 253) : "";
  const { website } = name ? await findAccessibleWebsite(db, userId, name, permission) : { website: null };
  return (website ?? null) as unknown as Site | null;
}
