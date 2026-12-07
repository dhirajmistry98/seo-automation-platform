import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { GOOGLE_SERVICES, getGoogleAccessToken, isGoogleService } from "@/lib/integrations/google";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const domain = query.get("domain")?.toLowerCase() || "";
  const verify = query.get("verify") === "1";
  const verifyService = query.get("service");
  if (verifyService && !isGoogleService(verifyService)) return NextResponse.json({ error: "Unknown Google integration." }, { status: 400 });
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, verify ? "integrations.manage" : "websites.read");
  if (!website) return NextResponse.json({ error: "Website not found." }, { status: 404 });
  const connections = await db.collection("google_connections").find({ organizationId: website.organizationId, domain }, { projection: { service: 1, status: 1, providerEmail: 1, connectedAt: 1, updatedAt: 1 } }).toArray();
  const reconnectRequired = new Set<string>();
  const checkFailed = new Set<string>();
  if (verify) await Promise.all(connections.map(async (item) => {
    const service = String(item.service);
    if (item.status !== "connected" || !isGoogleService(service) || verifyService && service !== verifyService) return;
    try { await getGoogleAccessToken(db, website.organizationId, domain, service, true); }
    catch (error) {
      if (error instanceof Error && error.message.includes(`Reconnect ${GOOGLE_SERVICES[service].label} to continue.`)) reconnectRequired.add(service);
      else checkFailed.add(service);
    }
  }));
  return NextResponse.json({ services: Object.entries(GOOGLE_SERVICES).map(([service, value]) => {
    const connection = connections.find((item) => item.service === service);
    return { service, label: value.label, status: reconnectRequired.has(service) ? "reconnect_required" : connection?.status || "disconnected", checkFailed: checkFailed.has(service), providerEmail: connection?.providerEmail || null, connectedAt: connection?.connectedAt || null };
  }) }, { headers: { "Cache-Control": "no-store" } });
}
