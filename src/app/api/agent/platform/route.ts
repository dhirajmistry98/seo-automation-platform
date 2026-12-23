import { NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { platformById } from "@/lib/agent/platforms";
import { readJsonLimited } from "@/lib/security/request";

/** Saves what the website is built with, so the agent knows how fixes reach it. Needs permission to manage integrations. */
export async function PUT(request: Request) {
  const g = await guard(request, "platform-set", 30);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ domain?: unknown; platform?: unknown }>(request, 1_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const site = await siteOr404(g.db, g.userId, parsed.value.domain, "integrations.manage");
  if (!site) return fail("Website not found or this account may not manage integrations.", 404);
  const platform = parsed.value.platform === null ? null : platformById(parsed.value.platform);
  if (parsed.value.platform !== null && !platform) return fail("Choose one of the listed platforms.");
  const now = new Date();
  const websites = g.db.collection("websites");
  if (platform) await websites.updateOne({ _id: site._id }, { $set: { platform: platform.id, platformSetAt: now, updatedAt: now, updatedBy: g.userId } });
  else await websites.updateOne({ _id: site._id }, { $unset: { platform: "", platformSetAt: "" } });
  await g.db.collection("audit_logs").insertOne({ ownerId: g.userId, userId: g.userId, actorId: g.userId, organizationId: site.organizationId, websiteDomain: site.domain, action: "website.platform.set", platform: platform?.id ?? null, createdAt: now });
  return NextResponse.json({ platform: platform?.id ?? null }, { headers: noStore });
}
