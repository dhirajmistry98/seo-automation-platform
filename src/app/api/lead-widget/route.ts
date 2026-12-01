import { ObjectId } from "mongodb";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { newWidgetId, parseSettings } from "@/lib/lead-widget";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { isSameOriginRequest, readJsonLimited, sameOriginError } from "@/lib/security/request";
import { failure, noStore } from "@/lib/security/site-request";

/** Create or change the signed-in user's audit widget, and remove leads. Each user has one widget. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const userId = session.user.id;
  const db = (await clientPromise).db();
  const limit = await consumeRateLimit(db, "lead-widget", userId, 60, 10 * 60_000);
  if (!limit.allowed) return failure("Too many requests. Please wait a few minutes.", 429, { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = await readJsonLimited<{ action?: unknown; leadId?: unknown }>(request, 4_096);
  if (!parsed.ok) return failure("Invalid request.", parsed.status);

  if (parsed.value.action === "delete-lead") {
    const id = typeof parsed.value.leadId === "string" && ObjectId.isValid(parsed.value.leadId) ? new ObjectId(parsed.value.leadId) : null;
    if (!id) return failure("Choose a lead to delete.", 400);
    // Scoped to this user, so one account can never remove another's leads.
    await db.collection("widget_leads").deleteOne({ _id: id, userId });
    return Response.json({ ok: true }, { headers: noStore });
  }
  if (parsed.value.action !== "save") return failure("Choose an action.", 400);
  const settings = parseSettings(parsed.value);
  if (!settings.ok) return failure(settings.error, 400);
  const existing = await db.collection("lead_widgets").findOne({ userId }, { projection: { widgetId: 1 } });
  const widgetId = typeof existing?.widgetId === "string" ? existing.widgetId : newWidgetId();
  await db.collection("lead_widgets").updateOne({ userId }, { $set: { ...settings.value, widgetId, updatedAt: new Date() }, $setOnInsert: { userId, createdAt: new Date() } }, { upsert: true });
  return Response.json({ widgetId, ...settings.value }, { headers: noStore });
}
