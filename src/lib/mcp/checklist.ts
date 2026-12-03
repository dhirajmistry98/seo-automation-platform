/** What a connected AI will find for a website: ready, old or missing, and where to fix it. */
export type ChecklistItem = { area: string; label: string; status: "ready" | "old" | "missing" | "unknown" | "optional"; total: number; newest: string | null; howToGet?: string; href: string };
type Area = { area: string; label: string; status: "available" | "missing" | "could_not_read"; total?: number; newest?: unknown; howToGet?: string };

const OLD_AFTER_DAYS = 30;
/** Only some websites can have these, so an empty one is not a gap. */
const OPTIONAL: Record<string, string> = { merchant: "Only for online shops that list products in Google Merchant Center.", business_profile: "Only for businesses with a location or service area on Google.", wordpress: "Only for WordPress websites." };
const audit = (domain: string) => `/dashboard/tools/audit?site=${encodeURIComponent(domain)}`;
const LINKS: Record<string, (domain: string) => string> = {
  audits: audit, issues: audit, pages: audit, health_history: audit,
  tasks: () => "/dashboard/tools/action-plan",
  bing: () => "/dashboard/bing",
  position_tracking: (domain) => `/dashboard/search-insights?site=${encodeURIComponent(domain)}`,
  field_speed: (domain) => `/dashboard/search-insights?site=${encodeURIComponent(domain)}`,
  local_listings: () => "/dashboard/local-seo/listings",
  keyword_lists: () => "/dashboard/keyword-lists",
  merchant: () => "/dashboard/integrations",
  business_profile: () => "/dashboard/integrations",
  wordpress: () => "/dashboard/wordpress",
  search_queries: () => "/dashboard/integrations",
  search_daily: () => "/dashboard/seo-overview",
  analytics: () => "/dashboard/integrations",
  pagespeed: () => "/dashboard/tools/pagespeed",
  ai_readiness: () => "/dashboard/visibility",
  ai_answers: () => "/dashboard/visibility",
  ai_engine_results: () => "/dashboard/visibility",
  backlinks: () => "/dashboard/backlinks",
  research_imports: (domain) => `/dashboard/research/${encodeURIComponent(domain)}#research-imports`,
  competitors: () => "/dashboard/integrations",
};

export function checklist(domain: string, areas: Area[], now = Date.now()): ChecklistItem[] {
  return areas.map((area) => {
    const when = area.newest ? new Date(area.newest as string).getTime() : NaN;
    const status = area.status === "could_not_read" ? "unknown" : area.status === "missing" ? (OPTIONAL[area.area] ? "optional" : "missing") : Number.isFinite(when) && now - when > OLD_AFTER_DAYS * 86_400_000 ? "old" : "ready";
    return { area: area.area, label: area.label, status, total: area.total ?? 0, newest: Number.isFinite(when) ? new Date(when).toISOString() : null, ...(status === "optional" ? { howToGet: OPTIONAL[area.area] } : area.howToGet ? { howToGet: area.howToGet } : {}), href: (LINKS[area.area] ?? audit)(domain) };
  });
}
