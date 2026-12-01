import { connection } from "next/server";
import { notFound } from "next/navigation";
import clientPromise from "@/lib/mongodb";
import { DEFAULT_SETTINGS, isWidgetId, parseSettings } from "@/lib/lead-widget";
import { AuditWidget } from "@/components/marketing/audit-widget";
import "./embed.css";

export const instant = false;
export const metadata = { title: "Free website audit", robots: { index: false, follow: false } };

/** The audit form that customers put on their own websites. It is shown inside a frame. */
export default async function EmbedPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!isWidgetId(id)) notFound();
  const row = await (await clientPromise).db().collection("lead_widgets").findOne({ widgetId: id });
  const settings = row ? parseSettings(row) : null;
  if (!settings?.ok) notFound();
  return <AuditWidget widgetId={id} settings={{ ...DEFAULT_SETTINGS, ...settings.value }} />;
}
