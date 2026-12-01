import { connection } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { DEFAULT_SETTINGS, parseSettings } from "@/lib/lead-widget";
import { LeadWidgetManager } from "@/components/workspace/lead-widget-manager";

export const instant = false;
export const metadata = { title: "Lead widget | SEO STUDIO" };

export default async function LeadWidgetPage() {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const db = (await clientPromise).db();
  const [row, leads] = await Promise.all([
    db.collection("lead_widgets").findOne({ userId: session.user.id }),
    db.collection("widget_leads").find({ userId: session.user.id }).sort({ createdAt: -1 }).limit(500).toArray(),
  ]);
  const saved = row ? parseSettings(row) : null;
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "";
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || (host ? `${requestHeaders.get("x-forwarded-proto") ?? "https"}://${host}` : "");
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> LEAD GENERATION</p><h1>Lead widget</h1><p>Put a free website audit on your own website. Visitors get a graded report, and you get their contact details.</p></div></header>
    <section className="workspace-section"><LeadWidgetManager
      origin={origin}
      widgetId={typeof row?.widgetId === "string" ? row.widgetId : null}
      settings={{ ...DEFAULT_SETTINGS, ...(saved?.ok ? saved.value : {}) }}
      leads={leads.map((lead) => ({ id: String(lead._id), createdAt: new Date(lead.createdAt).toISOString(), name: String(lead.name), email: String(lead.email), website: String(lead.website), grade: String(lead.grade), score: Number(lead.score) }))}
    /></section>
  </>;
}
