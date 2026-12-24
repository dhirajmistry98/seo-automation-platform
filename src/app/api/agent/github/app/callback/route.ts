import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { completeCallback, appConfigured } from "@/lib/agent/github-app";
import { findAccessibleWebsite } from "@/lib/organizations";

/** GitHub sends the browser back here after the install page. Nothing in the URL is trusted until it is verified. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  let origin = url.origin;
  try { if (process.env.NEXT_PUBLIC_APP_URL) origin = new URL(process.env.NEXT_PUBLIC_APP_URL).origin; } catch { /* keep the request origin */ }
  const back = (reason: string, domain?: string) => NextResponse.redirect(`${origin}/dashboard/agent?tab=connections&github=${encodeURIComponent(reason)}${domain ? `&domain=${encodeURIComponent(domain)}` : ""}`, { headers: { "Cache-Control": "no-store" } });
  const session = await auth();
  if (!session?.user?.id) return back("session_required");
  if (!appConfigured()) return back("not_configured");
  const db = (await clientPromise).db();
  const result = await completeCallback(db, session.user.id, { state: url.searchParams.get("state"), code: url.searchParams.get("code"), installationId: url.searchParams.get("installation_id"), error: url.searchParams.get("error") });
  if (!result.ok) return back(result.reason, result.domain);
  // The signed-in user must still be allowed to manage this website's integrations.
  const { website } = await findAccessibleWebsite(db, session.user.id, result.domain, "integrations.manage");
  if (!website) return back("denied", result.domain);
  return back("choose", result.domain);
}
