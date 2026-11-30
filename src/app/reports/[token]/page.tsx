import { connection } from "next/server";
import { notFound } from "next/navigation";
import clientPromise from "@/lib/mongodb";
import { loadSharedReport } from "@/lib/seo/shared-report";
import { ClientReportView } from "@/components/workspace/client-report-view";
import { PrintButton } from "@/components/workspace/print-button";
import "./shared-report.css";
export const instant = false;
export const metadata = { title: "Shared SEO report", robots: { index: false, follow: false }, referrer: "no-referrer" as const };
export default async function SharedReportPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();
  const snapshot = await loadSharedReport((await clientPromise).db(), token);
  if (!snapshot) notFound();
  return <main className="shared-report"><div className="shared-report-tools"><p>Read-only report snapshot</p><PrintButton /></div><ClientReportView snapshot={snapshot} /></main>;
}
