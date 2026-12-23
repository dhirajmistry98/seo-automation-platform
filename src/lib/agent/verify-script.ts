/** Verifies a change made through the SEO Studio script: the page must carry the script, and the page as the script renders it must show the change. */
import type { Db } from "mongodb";
import { fetchPublicHtml } from "@/lib/seo/crawler";
import { runPageCheck } from "@/lib/seo/page-check";
import { scriptRenderer } from "./snippet";
import { verifyLivePage, type Expectation } from "./verify";
import type { Site } from "./proposals";

export async function verifyScriptPage(db: Db, site: Site, rawUrl: string, expectation: Expectation) {
  const renderHtml = await scriptRenderer(db, site);
  const result = await verifyLivePage(String(site.domain), rawUrl, expectation, (url) => runPageCheck(url, { renderHtml }));
  if (!result.ok) return result;
  let present = false;
  try { present = Boolean(site.snippetKey) && (await fetchPublicHtml(result.url, String(site.domain))).html.includes(`/api/public/snippet/${String(site.snippetKey)}`); } catch { /* the page could not be read: not verified */ }
  const checks = [...result.checks, { name: "SEO Studio script is on the page", passed: present }];
  return { ...result, checks, passed: checks.every((item) => item.passed) };
}
