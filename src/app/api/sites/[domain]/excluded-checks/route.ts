import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { isSameOriginRequest, readJsonLimited, sameOriginError } from "@/lib/security/request";
import { cleanExcludedChecks } from "@/lib/seo/audit-checks/excluded";

/** Checks the website owner switched off. They are skipped from the next audit onwards. */
type Context = { params: Promise<{ domain: string }> };
const noStore = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: noStore });

async function website(context: Context, permission: "websites.read" | "websites.manage") {
  const session = await auth();
  if (!session?.user?.id) return { error: fail("Authentication required.", 401) };
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website: site } = await findAccessibleWebsite(db, session.user.id, domain, permission).catch(() => ({ website: null }));
  if (!site) return { error: fail("Website not found or access denied.", 404) };
  return { db, site };
}

export async function GET(_request: Request, context: Context) {
  const found = await website(context, "websites.read");
  if ("error" in found) return found.error;
  return NextResponse.json({ excludedChecks: cleanExcludedChecks(found.site.excludedChecks) }, { headers: noStore });
}

export async function PUT(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const found = await website(context, "websites.manage");
  if ("error" in found) return found.error;
  const parsed = await readJsonLimited<{ excludedChecks?: unknown }>(request, 8_192);
  if (!parsed.ok) return fail("Invalid request body.", parsed.status);
  const excludedChecks = cleanExcludedChecks(parsed.value.excludedChecks);
  await found.db.collection("websites").updateOne({ _id: found.site._id }, { $set: { excludedChecks, updatedAt: new Date() } });
  return NextResponse.json({ excludedChecks }, { headers: noStore });
}
