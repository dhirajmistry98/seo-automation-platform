import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { loadSiteSelection } from "@/lib/dashboard/site-selection";
import { DomainReport } from "@/components/workspace/domain-report";
import { DomainOverview } from "@/components/workspace/domain-overview";

export const instant = false;
export const metadata = { title: "Domain overview | SEO STUDIO" };

export default async function DomainOverviewPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { site: requested } = await searchParams;
  const { workspace, sites, site } = await loadSiteSelection(session.user.id, requested);
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> DOMAIN</p><h1>Domain overview</h1><p>Search, backlink and AI figures for your websites, plus public details for any domain.</p></div></header>
    {sites.length > 1 && <form className="gin-filters" method="get"><label>Website<select name="site" defaultValue={site?.domain} key={site?.domain}>{sites.map((item) => <option key={item.domain} value={item.domain}>{item.domain}</option>)}</select></label><button type="submit">Show</button></form>}
    {site && workspace.db && <DomainReport db={workspace.db} site={{ organizationId: site.organizationId, domain: site.domain }} />}
    <DomainOverview initialDomain={site?.domain ?? ""} view="overview" />
  </>;
}
