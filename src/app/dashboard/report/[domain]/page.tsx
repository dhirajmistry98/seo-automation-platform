import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite, hasOrganizationPermission } from "@/lib/organizations";
import { PrintButton } from "@/components/workspace/print-button";
import { ClientReportView } from "@/components/workspace/client-report-view";
import { ReportManager } from "@/components/workspace/report-manager";
import { loadClientSnapshot } from "@/lib/seo/client-report";
export const instant = false;
export const metadata = { title: "Site report | SEO STUDIO" };
export default async function SiteReportPage({ params, searchParams }: { params: Promise<{ domain: string }>; searchParams: Promise<{ snapshot?: string }> }) {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const domain = decodeURIComponent((await params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website, membership } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) notFound();
  const { snapshot: id } = await searchParams;
  let snapshot = await loadClientSnapshot(db, website);
  if (id) {
    const { ObjectId } = await import("mongodb");
    if (!/^[a-f\d]{24}$/i.test(id)) notFound();
    const saved = await db.collection("seo_client_reports").findOne({ _id: new ObjectId(id), organizationId: website.organizationId, websiteDomain: domain });
    if (!saved?.snapshot) notFound();
    snapshot = saved.snapshot;
  }
  const canManage = hasOrganizationPermission(membership?.role ?? (!website.organizationId && website.ownerId === session.user.id ? "owner" : ""), "websites.manage");
  return <><div className="site-report-toolbar no-print"><Link href="/dashboard/report">All reports</Link>{id && <Link href={`/dashboard/report/${encodeURIComponent(domain)}`}>Latest data</Link>}<PrintButton /></div><ReportManager domain={domain} canManage={canManage} /><ClientReportView snapshot={snapshot} /></>;
}
