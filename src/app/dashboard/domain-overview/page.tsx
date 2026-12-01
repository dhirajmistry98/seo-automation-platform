import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { loadSiteSelection } from "@/lib/dashboard/site-selection";
import { DomainOverview } from "@/components/workspace/domain-overview";

export const instant = false;
export const metadata = { title: "Domain overview | SEO STUDIO" };

export default async function DomainOverviewPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { site: requested } = await searchParams;
  const { site } = await loadSiteSelection(session.user.id, requested);
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> DOMAIN</p><h1>Domain overview</h1><p>Registration, DNS, certificate and home page details for any domain.</p></div></header>
    <DomainOverview initialDomain={site?.domain ?? ""} view="overview" />
  </>;
}
