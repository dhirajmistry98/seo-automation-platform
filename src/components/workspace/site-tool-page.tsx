import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import { SiteAuditControls, type ToolSection } from "@/components/workspace/site-audit-controls";
import { SiteIssueManager } from "@/components/workspace/site-issue-manager";
import { SiteSwitcher } from "@/components/workspace/site-switcher";
import { AuditOverviewCard } from "@/components/workspace/audit-overview-card";
import { WebsiteGrade } from "@/components/workspace/website-grade";
import { loadAuditOverview } from "@/lib/seo/audit-overview-data";
import { getWorkspaceData, websiteRole } from "@/lib/workspace-data";
import { hasOrganizationPermission } from "@/lib/organizations";

type Props = { section: Exclude<ToolSection, "all">; path: string; eyebrow: string; title: string; description: string; selectedSite?: string; view?: string; auditId?: string; severity?: string };

/** One dedicated page per site tool: pick a website, then use only that tool's controls. */
export async function SiteToolPage({ section, path, eyebrow, title, description, selectedSite, view, auditId, severity }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const workspace = await getWorkspaceData(session.user.id);
  const { websites, memberships } = workspace;
  const site = websites.find((item) => item.domain === selectedSite) ?? websites[0];
  const role = site ? websiteRole(memberships, site) : null;
  const canManage = hasOrganizationPermission(role, "websites.manage");
  const canAudit = hasOrganizationPermission(role, "audit.run");
  const canManageTasks = hasOrganizationPermission(role, "tasks.manage");
  const canManageIssues = hasOrganizationPermission(role, "issues.manage");
  const auditOverview = section === "audit" && site && workspace.db ? await loadAuditOverview(workspace.db, { organizationId: site.organizationId, domain: site.domain }, auditId).catch(() => null) : null;
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> {eyebrow}</p><h1>{title}</h1><p>{description}</p></div><Link href="/dashboard/tools" className="workspace-outline-link"><ArrowLeft size={15} /> All SEO tools</Link></header>
    {!workspace.available && <div className="workspace-alert" role="status">We can’t reach your saved data right now. Please refresh in a minute — if this keeps happening, contact support.</div>}
    {site ? <section className="workspace-section workspace-tool-section">
      <SiteSwitcher sites={websites} current={site.domain} path={path} />
      {auditOverview && view !== "graded" && <AuditOverviewCard domain={site.domain} data={auditOverview} severity={severity} />}
      {section === "audit" && site && <nav className="audit-views" aria-label="Audit type"><Link href={`${path}?site=${encodeURIComponent(site.domain)}`} aria-current={view !== "graded" ? "page" : undefined}>Technical audit</Link><Link href={`${path}?site=${encodeURIComponent(site.domain)}&view=graded`} aria-current={view === "graded" ? "page" : undefined}>Graded report</Link></nav>}
      {section === "audit" && view === "graded" && <section id="graded-report" className="workspace-graded-report" aria-label="Graded report"><div className="workspace-section-heading"><div><p className="workspace-eyebrow">QUICK GRADED REPORT</p><h2>Grade {site.name || site.domain}</h2><p>See a grade for each area, with up to 100 pages checked and a fix for every problem. No sign-off needed, so you can also try any other website address.</p></div></div><WebsiteGrade key={site.domain} initialUrl={site.url || `https://${site.domain}`} /></section>}
      {!(section === "audit" && view === "graded") && <article className="workspace-site-card workspace-tool-site" key={site.domain}>
        <div className="workspace-site-identity"><strong>{site.name || site.domain}</strong><small>{site.domain} · {site.verifiedAt ? "Verified" : "Verify ownership to use this tool"}</small></div>
        <Link className="workspace-site-settings" href="/dashboard/websites">Website settings</Link>
        {(canAudit || canManage || canManageTasks) ? <SiteAuditControls key={`${section}-${site.domain}`} section={section} domain={site.domain} siteUrl={site.url} verifiedAt={site.verifiedAt} lastAudit={site.lastAudit} canManageSite={canManage} canManageTasks={canManageTasks} canRunAudit={canAudit} /> : <p className="workspace-integration-locked">Your role on this website is read-only. Ask an administrator to run this tool.</p>}
        {section !== "pagespeed" && site.lastAudit && <SiteIssueManager domain={site.domain} auditId={site.lastAudit.auditId} canManage={canManageIssues} />}
      </article>}
    </section> : <section className="workspace-section"><div className="workspace-site-empty"><div><strong>{workspace.available ? "Add your website to use this tool" : "This tool can’t load right now"}</strong><p>{workspace.available ? "Add your website, confirm you own it, and this tool will be ready." : "We can’t reach your saved data right now. Please refresh in a minute."}</p></div>{workspace.available && <Link href="/dashboard/websites">Add your website</Link>}</div></section>}
  </>;
}
