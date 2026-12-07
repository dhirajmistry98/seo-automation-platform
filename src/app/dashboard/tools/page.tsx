import { connection } from "next/server";
import Link from "next/link";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { Activity, ArrowRightLeft, BarChart3, Braces, FileBarChart, FileSearch, FileText, Gauge, Globe2, LineChart, ListTodo, Network, Radar, ScanSearch, Search, ShieldCheck, Sparkles, Split, Target } from "lucide-react";
import { SiteAuditControls } from "@/components/workspace/site-audit-controls";
import { SiteIssueManager } from "@/components/workspace/site-issue-manager";
import { getWorkspaceData, websiteRole } from "@/lib/workspace-data";
import { hasOrganizationPermission } from "@/lib/organizations";

export const instant = false;

type LiveTool = { name: string; description: string; icon: typeof Target; state: string; href: string };
export const metadata = { title: "All SEO tools | SEO STUDIO" };

const liveTools: LiveTool[] = [
  { name: "Rank a page", description: "Pick a page and a keyword: see your Google position, what is missing, and a step-by-step plan to rank higher.", icon: Target, state: "Optimize a page", href: "/dashboard/rank-a-page" },
  { name: "Client-ready reports", description: "Branded PDF report per website: health trend, issues, PageSpeed, Search Console, keywords and AI readiness.", icon: FileBarChart, state: "Open reports", href: "/dashboard/report" },
  { name: "SEO checker", description: "Check any public page live for SEO health, on-page details, issues and AI search readiness.", icon: ScanSearch, state: "Check a page", href: "/dashboard/seo-checker" },
  { name: "Technical site audits", description: "Crawl verified pages for metadata, indexability, schema, errors and internal links, or get a quick graded report with a fix for every problem.", icon: FileSearch, state: "Run audit", href: "/dashboard/tools/audit" },
  { name: "Duplicate content", description: "Find similar pages and repeated titles or descriptions, with URL-by-URL guidance for redirects, canonicals or unique rewrites.", icon: FileSearch, state: "Review duplicates", href: "/dashboard/technical-tools/duplicates" },
  { name: "PageSpeed reports", description: "Load mobile and desktop Lighthouse scores and performance opportunities.", icon: Gauge, state: "Run PageSpeed", href: "/dashboard/tools/pagespeed" },
  { name: "SEO action plans", description: "Turn audit findings into tasks with an owner and due date, and track them to done.", icon: ListTodo, state: "Open action plan", href: "/dashboard/tools/action-plan" },
  { name: "Search Console & GA4", description: "Review verified search performance and authorized traffic reports.", icon: BarChart3, state: "Connect Google", href: "/dashboard/integrations" },
  { name: "SEO Authority Index", description: "Calculate a versioned authority estimate from Search Console and crawl evidence.", icon: Activity, state: "Open research", href: "/dashboard/research" },
  { name: "GEO, AEO & LLMO readiness", description: "Review first-party content and technical signals from the latest site crawl.", icon: Radar, state: "Open readiness", href: "/dashboard/visibility" },
  { name: "Keyword positions & quick wins", description: "Your real average positions and the keywords sitting at 4–20 that are closest to the top 3, from your own Search Console data.", icon: LineChart, state: "Find quick wins", href: "/dashboard/research" },
  { name: "SEO overview", description: "One page per site: health, search visibility, speed, AI visibility, growth trends and a prioritised list of what to fix next.", icon: BarChart3, state: "Open overview", href: "/dashboard/seo-overview" },
  { name: "Internal links", description: "Click depth, orphan and weakly linked pages, and which related pages should link to them.", icon: Network, state: "Analyse links", href: "/dashboard/internal-links" },
  { name: "Keyword strategy", description: "Topic clusters, search intent, keyword-to-page mapping, content gaps and quick wins from your own Search Console queries.", icon: Network, state: "Build strategy", href: "/dashboard/strategy" },
  { name: "Keyword ideas & questions", description: "Real Google autocomplete ideas and the questions people ask about a topic, free for any keyword.", icon: Sparkles, state: "Find keywords", href: "/dashboard/research" },
  { name: "Gemini AI visibility", description: "Ask Gemini (with Google Search) your customers' questions and see whether it mentions or cites your website.", icon: Radar, state: "Check visibility", href: "/dashboard/visibility" },
  { name: "Keyword cannibalization", description: "Searches where two or more of your pages compete, from your Search Console data. Free.", icon: Split, state: "Find conflicts", href: "/dashboard/research" },
  { name: "Schema Generator", description: "Build JSON-LD structured data for any page — Article, FAQ, Product, LocalBusiness, Event and more.", icon: Braces, state: "Generate schema", href: "/dashboard/tools/schema" },
  { name: "hreflang Builder", description: "Generate hreflang link tags and sitemap XML for international pages. Validates language codes.", icon: Globe2, state: "Build tags", href: "/dashboard/tools/hreflang" },
  { name: "Redirect Manager", description: "Store 301/302 redirect rules per site. Export as nginx, Apache .htaccess, Vercel JSON or CSV.", icon: ArrowRightLeft, state: "Manage redirects", href: "/dashboard/tools/redirects" },
  { name: "Content Brief (AI)", description: "AI-generated brief for writers: outline, schema recommendation, semantic keywords, CTAs, checklist.", icon: FileText, state: "Write a brief", href: "/dashboard/ai?tool=content-brief" },
  { name: "E-E-A-T Audit (AI)", description: "AI-scored audit of experience, expertise, authority, and trustworthiness signals on any page.", icon: ShieldCheck, state: "Audit a page", href: "/dashboard/ai?tool=eeat-audit" },
];

/** Hub categories, following the product's feature areas. Any tool not listed falls into "More tools". */
const TOOL_GROUPS: Array<{ title: string; blurb: string; names: string[] }> = [
  { title: "Performance & reporting", blurb: "Where you stand and what to do next.", names: ["SEO overview", "Client-ready reports", "Search Console & GA4", "SEO Authority Index"] },
  { title: "Keywords & content", blurb: "Find what to rank for and plan the content.", names: ["Keyword strategy", "Keyword ideas & questions", "Keyword positions & quick wins", "Keyword cannibalization", "Rank a page", "Content Brief (AI)", "E-E-A-T Audit (AI)"] },
  { title: "Technical SEO", blurb: "Crawl, speed and structure.", names: ["Technical site audits", "Duplicate content", "PageSpeed reports", "SEO action plans", "Internal links", "SEO checker", "Schema Generator", "hreflang Builder", "Redirect Manager"] },
  { title: "AI search", blurb: "How AI assistants see and cite your site.", names: ["Gemini AI visibility", "GEO, AEO & LLMO readiness"] },
];

export default async function SeoToolsPage() {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const workspace = await getWorkspaceData(session.user.id);
  const { websites, memberships } = workspace;
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> MEASURE & IMPROVE</p><h1>SEO tools</h1><p>Run available analysis and review each site&apos;s findings and action plan.</p></div><Link href="/dashboard/research" className="workspace-outline-link"><Search size={15} /> Open SEO research</Link></header>
    {!workspace.available && <div className="workspace-alert" role="status">We can’t reach your saved data right now. Please refresh in a minute — if this keeps happening, contact support.</div>}
    <section className="workspace-section workspace-tool-section"><div className="workspace-section-heading"><div><p className="workspace-eyebrow">READY TO USE</p><h2>Live tools</h2><p>Run them from a verified website. Results are saved in that website’s history.</p></div></div>
      {(() => {
        const used = new Set<string>();
        const sections = TOOL_GROUPS.map((group) => ({ ...group, tools: group.names.flatMap((name) => { const tool = liveTools.find((item) => item.name === name); if (tool) used.add(name); return tool ? [tool] : []; }) }));
        const rest = liveTools.filter((tool) => !used.has(tool.name));
        if (rest.length) sections.push({ title: "More tools", blurb: "", names: [], tools: rest });
        return sections.map((group) => <div className="workspace-tool-group" key={group.title}><h3>{group.title}{group.blurb && <small>{group.blurb}</small>}</h3><div className="workspace-tool-grid">{group.tools.map(({ name, description, icon: Icon, state, href }) => <Link className="workspace-tool-card" href={href} key={name}><span><Icon size={18} aria-hidden="true" /></span><div><h3>{name}</h3><p>{description}</p></div><small>{state}</small></Link>)}</div></div>);
      })()}
    </section>
    <section id="website-controls" className="workspace-section workspace-tool-section"><div className="workspace-section-heading"><div><p className="workspace-eyebrow">BY WEBSITE</p><h2>All controls by website</h2><p>Every control for each site in one place. The tools above open each one on its own page.</p></div></div>
      {websites.length ? <div className="workspace-site-list">{websites.map((site) => {
        const role = websiteRole(memberships, site);
        const canManage = hasOrganizationPermission(role, "websites.manage");
        const canAudit = hasOrganizationPermission(role, "audit.run");
        const canManageTasks = hasOrganizationPermission(role, "tasks.manage");
        const canManageIssues = hasOrganizationPermission(role, "issues.manage");
        return <article className="workspace-site-card workspace-tool-site" key={site.domain}><span className="workspace-site-mark"><FileSearch size={17} /></span><div className="workspace-site-identity"><strong>{site.name || site.domain}</strong><small>{site.domain} · {site.verifiedAt ? "Verified" : "DNS verification required"}</small></div><Link className="workspace-site-settings" href="/dashboard/websites">Website page</Link>{(canAudit || canManage || canManageTasks) && <SiteAuditControls domain={site.domain} siteUrl={site.url} verifiedAt={site.verifiedAt} lastAudit={site.lastAudit} canManageSite={canManage} canManageTasks={canManageTasks} canRunAudit={canAudit} />}{site.lastAudit && <SiteIssueManager domain={site.domain} auditId={site.lastAudit.auditId} canManage={canManageIssues} />}</article>;
      })}</div> : <div className="workspace-site-empty"><span><FileSearch size={18} /></span><div><strong>{workspace.available ? "Add your website to use the SEO tools" : "SEO tools can’t load right now"}</strong><p>{workspace.available ? "Once your website is added and you’ve confirmed you own it, you can scan it for problems and get a step-by-step fix list." : "We can’t reach your saved data right now. Please refresh in a minute — if this keeps happening, contact support."}</p></div>{workspace.available && <Link href="/dashboard/websites">Add your website</Link>}</div>}
    </section>
  </>;
}
