import type { AuditedPage } from "../audit.ts";
import { issue, plural } from "./issue.ts";

export const EXTERNAL_CHECK_LIMIT = 150;
const CONCURRENCY = 8;

export type LinkStatus = { status: number | null };
export type StatusFetcher = (url: string) => Promise<LinkStatus>;

/**
 * Only clear failures count as broken. Many sites refuse bots (401, 403, 429, 999) and that says nothing
 * about whether a human can open the link, so those and network timeouts are left unreported.
 */
export const isBroken = (status: number | null) => status === 404 || status === 410 || (status !== null && status >= 500 && status <= 599);

/** Checks each distinct external link once (up to the limit) and adds a warning to every page that links to a broken one. */
export async function addExternalLinkChecks(pages: AuditedPage[], fetchStatus: StatusFetcher, shouldStop: () => boolean = () => false) {
  const unique = [...new Set(pages.flatMap((page) => page.externalLinks))].slice(0, EXTERNAL_CHECK_LIMIT);
  const results = new Map<string, number | null>();
  let next = 0;
  const worker = async () => {
    while (next < unique.length && !shouldStop()) {
      const url = unique[next++];
      try { results.set(url, (await fetchStatus(url)).status); } catch { results.set(url, null); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, unique.length) }, worker));
  for (const page of pages) {
    const broken = page.externalLinks.filter((url) => isBroken(results.get(url) ?? null));
    if (broken.length) page.issues.push(issue("external.broken_link", "Broken external link", "warning", `This page links to ${plural(broken.length, "page")} on other websites that no longer work.`, "Update the links to a working page or remove them.", broken.slice(0, 5).map((url) => `${url} (HTTP ${results.get(url)})`).join(", ")));
  }
  return { checked: results.size, total: new Set(pages.flatMap((page) => page.externalLinks)).size };
}
