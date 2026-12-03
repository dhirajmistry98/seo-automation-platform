import { connection } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Search } from "lucide-react";
import { auth } from "@/auth";
import { getWorkspaceData, websiteRole } from "@/lib/workspace-data";
import { hasOrganizationPermission } from "@/lib/organizations";
import { KEYWORD_REPORT_KINDS, researchLanding } from "@/lib/seo/research-landing";

export const instant = false;

export const metadata = { title: "Keyword research | SEO STUDIO" };

export default async function ResearchSitesPage({ searchParams }: { searchParams?: Promise<{ all?: string }> }) {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const workspace = await getWorkspaceData(session.user.id);
  // Open the saved results straight away. "All websites" (?all=1) still shows the list.
  if (!(await searchParams)?.all && workspace.db) {
    const readable = workspace.websites.filter((site) => hasOrganizationPermission(websiteRole(workspace.memberships, site), "reports.read"));
    const newest = readable.length ? await workspace.db.collection("seo_research_reports").findOne(
      { kind: { $in: KEYWORD_REPORT_KINDS }, $or: readable.map((site) => ({ organizationId: site.organizationId, websiteDomain: site.domain })) },
      { sort: { fetchedAt: -1 }, projection: { websiteDomain: 1 } },
    ).catch(() => null) : null;
    const landing = researchLanding(readable, newest ? String(newest.websiteDomain) : null);
    if (landing) redirect(landing);
  }
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> SEARCH INTELLIGENCE</p><h1>Keyword research</h1><p>Find keyword ideas and questions, then use Search Console to review average positions and opportunities.</p></div></header>
    {!workspace.available && <div className="workspace-alert" role="status">We can’t reach your saved data right now. Please refresh in a minute — if this keeps happening, contact support.</div>}
    {workspace.websites.length ? <section className="workspace-section workspace-tool-section"><div className="workspace-section-heading"><div><p className="workspace-eyebrow">CHOOSE A WEBSITE</p><h2>Research workspace</h2><p>Reports are saved to the selected website and shared with members who can view reports.</p></div></div><div className="workspace-site-list">{workspace.websites.map((site) => <Link className="workspace-site-card workspace-research-site" href={`/dashboard/research/${encodeURIComponent(site.domain)}`} key={site.domain}><span className="workspace-site-mark"><Search size={17} /></span><div className="workspace-site-identity"><strong>{site.name || site.domain}</strong><small>{site.domain} · {site.verifiedAt ? "Verified" : "Not verified"}</small></div><span className="workspace-site-settings">Open research</span></Link>)}</div></section> : <div className="workspace-site-empty"><span><Search size={18} /></span><div><strong>Add your website to start researching</strong><p>Choose a website to save keyword ideas and connect its Search Console property.</p></div><Link href="/dashboard/websites">Add your website</Link></div>}
  </>;
}
