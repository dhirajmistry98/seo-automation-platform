import type { AuditedPage } from "../audit.ts";
import { plural, withCount } from "./issue.ts";

export const EXTERNAL_CHECK_LIMIT = 150;
const CONCURRENCY = 8;

export type LinkStatus = { status: number | null; finalUrl?: string; redirects?: number };
export type StatusFetcher = (url: string) => Promise<LinkStatus>;

/**
 * Only clear failures count as broken. Many sites refuse bots (401, 403, 429, 999) and that says nothing
 * about whether a human can open the link, so those and network timeouts are left unreported.
 */
export const isBroken = (status: number | null) => status === 404 || status === 410 || (status !== null && status >= 500 && status <= 599);

const withoutLanguage = (value: string) => {
  try { const url = new URL(value); for (const name of ["hl", "gl"]) url.searchParams.delete(name); return url.href; } catch { return value; }
};

/** Checks each distinct external link once (up to the limit) and adds a warning to every page that links to a broken one. */
export async function addExternalLinkChecks(pages: AuditedPage[], fetchStatus: StatusFetcher, shouldStop: () => boolean = () => false) {
  const unique = [...new Set(pages.flatMap((page) => page.externalLinks))].slice(0, EXTERNAL_CHECK_LIMIT);
  const results = new Map<string, LinkStatus>();
  let next = 0;
  const worker = async () => {
    while (next < unique.length && !shouldStop()) {
      const url = unique[next++];
      try { results.set(url, await fetchStatus(url)); } catch { results.set(url, { status: null }); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, unique.length) }, worker));
  for (const page of pages) {
    const broken = page.externalLinks.filter((url) => isBroken(results.get(url)?.status ?? null));
    if (broken.length) page.issues.push(withCount(broken.length, "external.broken_link", "Broken external link", "warning", `This page links to ${plural(broken.length, "page")} on other websites that no longer work.`, "Update the links to a working page or remove them.", broken.slice(0, 5).map((url) => `${url} (HTTP ${results.get(url)?.status})`).join(", ")));
    const blocked = page.externalLinks.filter((url) => [401, 403, 429, 999].includes(results.get(url)?.status ?? 0));
    if (blocked.length) page.issues.push(withCount(blocked.length, "external.blocked_link", "External links could not be verified", "notice", "The destination refused the crawler. This does not prove the link is broken.", "Open these destinations manually and confirm they still work for visitors.", blocked.slice(0, 5).map((url) => `${url} (HTTP ${results.get(url)?.status})`).join(", ")));
    const redirected = page.externalLinks.filter((url) => (results.get(url)?.redirects ?? 0) > 0 && results.get(url)?.finalUrl && withoutLanguage(results.get(url)!.finalUrl!) !== withoutLanguage(url));
    if (redirected.length) page.issues.push(withCount(redirected.length, "external.redirect", "External links redirect", "notice", "Some outgoing links redirect before reaching their destination.", "Link directly to the final destination when it is trustworthy and relevant.", redirected.slice(0, 5).map((url) => `${url} → ${results.get(url)?.finalUrl}`).join(", ")));
  }
  return { checked: results.size, total: new Set(pages.flatMap((page) => page.externalLinks)).size };
}

export const IMAGE_CHECK_LIMIT = 150;

/** Image addresses on a page, made absolute. Inline data: images are skipped. */
const imageUrls = (page: AuditedPage) => [...new Set(page.images.flatMap((image) => {
  try { const url = new URL(image.src, page.finalUrl); return ["http:", "https:"].includes(url.protocol) ? [url.href] : []; } catch { return []; }
}))];

/** Checks each distinct image once (up to the limit) and warns on every page that shows a broken one. */
export async function addImageChecks(pages: AuditedPage[], fetchStatus: StatusFetcher, shouldStop: () => boolean = () => false) {
  const perPage = new Map(pages.map((page) => [page, imageUrls(page)]));
  const unique = [...new Set([...perPage.values()].flat())].slice(0, IMAGE_CHECK_LIMIT);
  const results = new Map<string, number | null>();
  let next = 0;
  const worker = async () => {
    while (next < unique.length && !shouldStop()) {
      const url = unique[next++];
      try { results.set(url, (await fetchStatus(url)).status); } catch { results.set(url, null); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, unique.length) }, worker));
  for (const [page, urls] of perPage) {
    const broken = urls.filter((url) => isBroken(results.get(url) ?? null));
    if (broken.length) page.issues.push(withCount(broken.length, "images.broken", "Broken images", "warning", `${plural(broken.length, "image")} on this page cannot be loaded.`, "Replace or remove the image, or fix its address.", broken.slice(0, 5).map((url) => `${url} (HTTP ${results.get(url)})`).join(", ")));
  }
  return { checked: results.size };
}
