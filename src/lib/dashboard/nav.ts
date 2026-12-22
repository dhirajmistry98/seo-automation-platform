/** Single source of truth for dashboard navigation. Icons are looked up by name in the navigation component. */
export type NavIcon = "workspace" | "websites" | "reports" | "seo" | "domain" | "local" | "technical" | "ai" | "agent" | "connect" | "google" | "bing" | "plan" | "tools" | "wordpress" | "integrations" | "account";
export type NavItem = { href: string; label: string; icon?: NavIcon; /** Extra path prefixes that keep this item highlighted. */ also?: string[] };
/** A collapsible heading with its own pages underneath. */
export type NavSection = { key: string; label: string; icon: NavIcon; children: NavItem[] };
export type NavEntry = NavItem | NavSection;
export type NavGroup = { key: string; label?: string; entries: NavEntry[] };

export const NAV_GROUPS: NavGroup[] = [
  { key: "main", entries: [
    { href: "/dashboard", label: "Workspace", icon: "workspace" },
    { href: "/dashboard/websites", label: "Websites", icon: "websites" },
    { href: "/dashboard/report", label: "Reports", icon: "reports" },
  ] },
  { key: "growth", label: "SEO & GROWTH", entries: [
    { key: "seo", label: "SEO", icon: "seo", children: [
      { href: "/dashboard/seo-overview", label: "SEO overview" },
      { href: "/dashboard/search-insights", label: "Position tracking" },
      { href: "/dashboard/research", label: "Keyword research" },
      { href: "/dashboard/strategy", label: "Keyword strategy" },
      { href: "/dashboard/keyword-lists", label: "Keyword lists" },
      { href: "/dashboard/content-gaps", label: "Content gap finder" },
      { href: "/dashboard/rank-a-page", label: "Rank a page" },
      { href: "/dashboard/lead-widget", label: "Lead widget" },
      { href: "/dashboard/seo-checker", label: "SEO checker" },
      { href: "/dashboard/backlinks", label: "Backlink checker" },
    ] },
    { key: "domain", label: "Domain", icon: "domain", children: [
      { href: "/dashboard/domain-overview", label: "Domain overview" },
      { href: "/dashboard/domain-overview/security", label: "Security checklist" },
    ] },
    { key: "local", label: "Local SEO", icon: "local", children: [
      { href: "/dashboard/local-seo", label: "Business check" },
      { href: "/dashboard/local-seo/listings", label: "Listing checker" },
      { href: "/dashboard/local-seo/reviews", label: "Reviews" },
      { href: "/dashboard/local-seo/maps-rank", label: "Maps rank grid" },
      { href: "/dashboard/local-seo/keywords", label: "Local keywords" },
      { href: "/dashboard/local-seo/markup", label: "Business markup" },
    ] },
    { key: "technical", label: "Technical SEO", icon: "technical", children: [
      { href: "/dashboard/tools/audit", label: "Site audit" },
      { href: "/dashboard/internal-links", label: "Internal links" },
      { href: "/dashboard/technical-tools", label: "Technical toolkit" },
      { href: "/dashboard/technical-tools/duplicates", label: "Duplicate content" },
      { href: "/dashboard/tools/pagespeed", label: "PageSpeed" },
    ] },
    { key: "ai", label: "AI & GEO", icon: "ai", children: [
      { href: "/dashboard/ai", label: "AI Studio" },
      { href: "/dashboard/visibility", label: "AI visibility" },
    ] },
    { key: "google", label: "Google Search", icon: "google", children: [
      { href: "/dashboard/google/history", label: "Search Console history" },
      { href: "/dashboard/google/search", label: "Search launcher" },
      { href: "/dashboard/google/tips", label: "SEO tips" },
      { href: "/dashboard/google/settings", label: "Console settings" },
    ] },
    { key: "bing", label: "Bing Search", icon: "bing", children: [
      { href: "/dashboard/bing", label: "Bing performance" },
      { href: "/dashboard/bing/submit", label: "Sitemaps and pages" },
    ] },
    { href: "/dashboard/tools/action-plan", label: "Action plan", icon: "plan" },
    { href: "/dashboard/tools", label: "All SEO tools", icon: "tools" },
  ] },
  { key: "integrations", label: "INTEGRATIONS", entries: [
    { href: "/dashboard/agent", label: "AI agent", icon: "agent" },
    { href: "/dashboard/ai-agents", label: "Connect AI apps", icon: "connect" },
    { href: "/dashboard/wordpress", label: "WordPress", icon: "wordpress" },
    { href: "/dashboard/integrations", label: "Integrations", icon: "integrations" },
  ] },
];

/** Shown on its own at the bottom of the sidebar. */
export const NAV_ACCOUNT: NavItem = { href: "/dashboard/account", label: "Account", icon: "account" };

export const isSection = (entry: NavEntry): entry is NavSection => "children" in entry;
export const NAV_ITEMS: NavItem[] = [...NAV_GROUPS.flatMap((group) => group.entries.flatMap((entry) => (isSection(entry) ? entry.children : [entry]))), NAV_ACCOUNT];

/** The one nav item that owns this path: the exact match, or else the longest matching prefix. */
export function activeNavHref(pathname: string): string | null {
  if (pathname === "/dashboard") return "/dashboard";
  let best: { href: string; length: number } | null = null;
  for (const item of NAV_ITEMS) {
    if (item.href === "/dashboard") continue;
    for (const prefix of [item.href, ...(item.also ?? [])]) {
      if ((pathname === prefix || pathname.startsWith(`${prefix}/`)) && (!best || prefix.length > best.length)) best = { href: item.href, length: prefix.length };
    }
  }
  return best?.href ?? null;
}
