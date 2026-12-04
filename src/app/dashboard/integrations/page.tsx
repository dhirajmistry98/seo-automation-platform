import { connection } from "next/server";
import Link from "next/link";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { ArrowRight, Boxes, LockKeyhole, Search } from "lucide-react";
import { GoogleDataCard } from "@/components/workspace/google-data-card";
import { McpAccessCard } from "@/components/workspace/mcp-access-card";
import { VerifyOwnershipLink } from "@/components/workspace/verify-ownership-link";
import { getWorkspaceData, websiteRole } from "@/lib/workspace-data";
import { hasOrganizationPermission } from "@/lib/organizations";
import { googleConnectMessage } from "@/lib/integrations/google-connect-errors";

export const instant = false;

export const metadata = { title: "Integrations | SEO STUDIO" };

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ integration?: string; service?: string }> }) {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const workspace = await getWorkspaceData(session.user.id);
  const { websites, memberships } = workspace;
  const query = await searchParams;
  const statusMessage = query.integration === "connected"
    ? `${query.service || "Google service"} connected. Open its website below to view available reports.`
    : query.integration ? `${query.service ? `${query.service.replaceAll("_", " ")}: ` : ""}${googleConnectMessage(query.integration)}` : "";
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> AUTHORIZED DATA</p><h1>Integrations</h1><p>Connect reporting services per website. Only data your connected accounts can access will appear.</p></div></header>
    <section className="workspace-section workspace-integrations-intro"><span><LockKeyhole size={19} /></span><div><p className="workspace-eyebrow">YOUR CONNECTIONS</p><h2>Control data access by website</h2><p>Google OAuth grants reporting access to Search Console, GA4, Merchant Center, or Business Profile. WordPress uses its own website token and plugin.</p></div><Link href="/dashboard/websites">Manage websites</Link></section>
    <McpAccessCard websites={websites.map((site) => String(site.domain))} />
    <div className="workspace-quick-links is-single"><Link href="/dashboard/bing"><span><Search size={17} aria-hidden="true" /></span><strong>Bing Webmaster Tools</strong><small>Connect your sites to see Bing search reports and submit sitemaps and pages.</small><ArrowRight size={15} aria-hidden="true" /></Link></div>
    {statusMessage && <div className={`workspace-alert${query.integration === "connected" ? " is-success" : ""}`} role="status">{statusMessage}</div>}
    {!workspace.available && <div className="workspace-alert" role="status">We can’t reach your saved data right now. Please refresh in a minute — if this keeps happening, contact support.</div>}
    {!websites.length ? <section className="workspace-section"><div className="workspace-site-empty"><span><Boxes size={18} /></span><div><strong>{workspace.available ? "Add your website before connecting Google" : "Connections can’t load right now"}</strong><p>{workspace.available ? "Google Search Console, Analytics and WordPress connect to a specific website. Add yours and confirm you own it, then connect here." : "We can’t reach your saved data right now. Please refresh in a minute — if this keeps happening, contact support."}</p></div>{workspace.available && <Link href="/dashboard/websites">Add your website</Link>}</div></section> : <section className="workspace-section workspace-integration-sites"><div className="workspace-section-heading"><div><p className="workspace-eyebrow">WEBSITE CONNECTIONS</p><h2>Available sites</h2><p>Connections are scoped separately for each site and organization.</p></div></div>
      <div className="workspace-integration-list">{websites.map((site) => {
        const role = websiteRole(memberships, site);
        const canConnect = hasOrganizationPermission(role, "integrations.manage");
        return <article className="workspace-integration-site" key={site.domain}><header><div><span className="workspace-site-mark"><Boxes size={17} /></span><span><strong>{site.name || site.domain}</strong><small>{site.domain} · {site.verifiedAt ? "Verified" : "Verify ownership to connect"}</small></span></div><span className="workspace-integration-role">{canConnect ? "Integration manager" : "Read access"}</span></header>{site.verifiedAt ? <><GoogleDataCard domain={site.domain} canConnect={canConnect} /><Link className="workspace-wordpress-link" href="/dashboard/wordpress"><span><strong>WordPress</strong><small>Connect the plugin, sync pages and manage redirects on its own page</small></span><ArrowRight size={16} aria-hidden="true" /></Link></> : <p className="workspace-integration-locked">Confirm you own this website first, then you can connect Google or WordPress. <VerifyOwnershipLink domain={site.domain} /></p>}</article>;
      })}</div>
    </section>}
  </>;
}
