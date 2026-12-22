import { NAV_GROUPS, isSection, type NavItem } from "@/lib/dashboard/nav";

/** One plain sentence per dashboard page, shown on /doc. A test keeps this in step with the sidebar, so a new page cannot ship undocumented. */
export const FEATURE_TEXT: Record<string, string> = {
  "/dashboard": "Your starting point: what changed, what needs attention and what to do next.",
  "/dashboard/websites": "Add a website, verify that you own it, and manage its settings.",
  "/dashboard/report": "Saved and shareable SEO reports for a website.",
  "/dashboard/seo-overview": "Search Console clicks and impressions, top searches and pages, and trends in one view.",
  "/dashboard/search-insights": "Your Search Console positions, competitor keyword comparisons from matching imports, ranking changes and landing page trends.",
  "/dashboard/research": "Find keyword ideas and questions, then use Search Console to review average positions and opportunities.",
  "/dashboard/strategy": "Topic clusters, search intent, page mapping and content gaps, built from your own Search Console queries and crawled pages.",
  "/dashboard/keyword-lists": "Save the searches you care about, group them with tags and keep notes.",
  "/dashboard/content-gaps": "Find searches you already appear for but have no page about.",
  "/dashboard/rank-a-page": "Enter a page and the keyword you want it to rank for. Get your current Google position, what is missing on the page, and a plan to move up.",
  "/dashboard/lead-widget": "Put a free website audit on your own website. Visitors get a graded report, and you get their contact details.",
  "/dashboard/seo-checker": "Fetch any public page right now and see its SEO health, on-page details, issues and AI search readiness.",
  "/dashboard/backlinks": "Check which websites really link to you, what the link says, and whether search engines may follow it.",
  "/dashboard/domain-overview": "A domain summary from your own Search Console, audit and uploaded data, with its source and date.",
  "/dashboard/domain-overview/security": "Check the security of any domain and see what to fix.",
  "/dashboard/local-seo": "Check that your business name, address and phone are consistent across your pages.",
  "/dashboard/local-seo/listings": "See whether directories and social pages show the same business details.",
  "/dashboard/local-seo/reviews": "Track your Google review progress, rating and customer feedback in one place.",
  "/dashboard/local-seo/maps-rank": "See where your business appears in Google Maps from spots around it.",
  "/dashboard/local-seo/keywords": "Find how people word searches for your services in your area.",
  "/dashboard/local-seo/markup": "Create structured data that describes your local business to search engines.",
  "/dashboard/tools/audit": "Crawl your site and list technical and on-page issues by importance.",
  "/dashboard/internal-links": "See how your pages link to each other and where links are missing.",
  "/dashboard/technical-tools": "Sitemaps, robots.txt, links, duplicates, crawl changes, page checks, images, server logs and IndexNow.",
  "/dashboard/technical-tools/duplicates": "Find pages with the same or very similar content.",
  "/dashboard/tools/pagespeed": "Speed and Core Web Vitals results for your pages.",
  "/dashboard/ai": "AI tools for SEO work. They use your connected data and need an AI key set up on the server.",
  "/dashboard/visibility": "GEO, AEO and LLMO technical and content-structure signals for each crawled website.",
  "/dashboard/google/history": "Every day of clicks and impressions since you connected, kept after Google's 16-month limit.",
  "/dashboard/google/search": "Run one search across Google and AI answer engines, and see who gets linked.",
  "/dashboard/google/tips": "Practical ideas from marketers, with steps and what to double-check. These are not official Google guidelines.",
  "/dashboard/google/settings": "Choose which Search Console property and settings SEO Studio uses.",
  "/dashboard/bing": "Your clicks, impressions, searches and pages from Bing Webmaster Tools.",
  "/dashboard/bing/submit": "Submit sitemaps and pages to Bing.",
  "/dashboard/tools/action-plan": "A short, ordered list of what to fix first.",
  "/dashboard/tools": "All SEO tools in one list.",
  "/dashboard/ai-agents": "Connect SEO Studio to ChatGPT, Claude, Codex or any MCP app, install the skills, and see which apps are connected.",
  "/dashboard/agent": "Chat with an SEO agent that reads your saved data, uses skills, proposes changes for your approval, and runs browser tests.",
  "/dashboard/wordpress": "Connect the SEO Studio WordPress plugin to manage supported on-page settings.",
  "/dashboard/integrations": "Connect Google, Bing and AI apps, and manage access keys.",
  "/dashboard/account": "Your profile, security, team and data export or deletion.",
};

export type FeatureGroup = { title: string; items: Array<{ href: string; label: string; text: string }> };

/** The sidebar, in order, with a description for each page. */
export function featureGroups(): FeatureGroup[] {
  const describe = (item: NavItem) => ({ href: item.href, label: item.label, text: FEATURE_TEXT[item.href] ?? "" });
  const groups: FeatureGroup[] = [];
  for (const group of NAV_GROUPS) {
    const loose: NavItem[] = [];
    for (const entry of group.entries) {
      if (isSection(entry)) groups.push({ title: entry.label, items: entry.children.map(describe) });
      else loose.push(entry);
    }
    if (loose.length) groups.push({ title: group.label ?? "Workspace", items: loose.map(describe) });
  }
  return groups;
}
