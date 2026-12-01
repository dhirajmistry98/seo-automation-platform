import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { loadSiteSelection } from "@/lib/dashboard/site-selection";
import { DomainOverview } from "@/components/workspace/domain-overview";

export const instant = false;
export const metadata = { title: "Domain security checklist | SEO STUDIO" };

export default async function DomainSecurityPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { site: requested } = await searchParams;
  const { site } = await loadSiteSelection(session.user.id, requested);
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> DOMAIN</p><h1>Security checklist</h1><p>Check the security of any domain and see what to fix.</p></div></header>
    <DomainOverview initialDomain={site?.domain ?? ""} view="security" />
  </>;
}
