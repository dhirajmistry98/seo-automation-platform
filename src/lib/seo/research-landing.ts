export const KEYWORD_REPORT_KINDS = ["keywords", "questions", "rank", "quick_wins", "cannibalization"];

type Site = { domain: string };

/**
 * Where Keyword research should open: the website with the newest saved report, or the only website there is.
 * Null means the user has several websites and no reports yet, so they choose one.
 */
export function researchLanding(sites: Site[], newestDomain: string | null) {
  const site = sites.find((item) => item.domain === newestDomain) ?? (sites.length === 1 ? sites[0] : null);
  return site ? `/dashboard/research/${encodeURIComponent(site.domain)}` : null;
}
