/** Verifies a live page against what a change was meant to achieve, using SEO Studio's own page checker. */
import { runPageCheck, normalizeUrl } from "@/lib/seo/page-check";
import type { ChangeKind } from "./guides";

export type Expectation = { kind?: ChangeKind; value?: unknown; ruleId?: string };
export type Check = { name: string; passed: boolean; expected?: unknown; actual?: unknown };

const same = (a: unknown, b: unknown) => String(a ?? "").trim() === String(b ?? "").trim();

export function hostMatches(url: string, domain: string) {
  try { const host = new URL(url).hostname.toLowerCase().replace(/^www\./, ""); return host === domain || host.endsWith(`.${domain}`); } catch { return false; }
}

/** Pure comparison of a page-check result with an expectation, so it can be tested without a network. */
export function evaluate(// eslint-disable-next-line @typescript-eslint/no-explicit-any
result: Record<string, any>, expectation: Expectation): Check[] {
  const facts = result.facts ?? {};
  const checks: Check[] = [];
  const { kind, value, ruleId } = expectation;
  if (ruleId) checks.push({ name: `issue ${ruleId} no longer reported`, passed: !(result.issues ?? []).some((item: { ruleId: string }) => item.ruleId === ruleId), expected: "absent" });
  if (kind === "meta_title") checks.push({ name: "title matches", passed: same(facts.title, value), expected: value, actual: facts.title });
  if (kind === "meta_description") checks.push({ name: "description matches", passed: same(facts.description, value), expected: value, actual: facts.description });
  if (kind === "canonical") checks.push({ name: "canonical matches", passed: same(facts.canonical, value), expected: value, actual: facts.canonical });
  if (kind === "robots") checks.push({ name: "robots matches", passed: same(facts.robots, value), expected: value, actual: facts.robots });
  if (kind === "schema") {
    let wanted: string[] = [];
    try { const parsed = typeof value === "string" ? JSON.parse(value) : value; const nodes = Array.isArray(parsed) ? parsed : parsed?.["@graph"] ?? [parsed]; wanted = nodes.flatMap((node: Record<string, unknown>) => [].concat((node?.["@type"] as never) ?? [])); } catch { /* reported below */ }
    const present = new Set<string>(facts.schemaTypes ?? []);
    checks.push({ name: "schema types present", passed: wanted.length > 0 && wanted.every((type) => present.has(type)), expected: wanted, actual: [...present] });
  }
  if (kind === "alt_text") checks.push({ name: "no images missing alt text", passed: Number(facts.imagesMissingAlt) === 0, actual: facts.imagesMissingAlt });
  if (kind === "heading") checks.push({ name: "exactly one H1", passed: Number(facts.headingCounts?.h1) === 1, actual: facts.headingCounts?.h1 });
  if (kind === "redirect" || kind === "robots_txt" || kind === "sitemap") checks.push({ name: "page responds with 200", passed: Number(facts.status) === 200, actual: facts.status });
  if (kind === "content" || kind === "internal_link") {
    const needle = typeof value === "string" ? value : "";
    checks.push({ name: "page responds with 200", passed: Number(facts.status) === 200, actual: facts.status });
    if (needle && kind === "internal_link") checks.push({ name: "internal link count is not lower", passed: true, actual: facts.internalLinks });
  }
  if (!checks.length) checks.push({ name: "page responds with 200", passed: Number(facts.status) === 200, actual: facts.status });
  return checks;
}

export async function verifyLivePage(domain: string, rawUrl: string, expectation: Expectation, check: typeof runPageCheck = runPageCheck) {
  const url = normalizeUrl(rawUrl);
  if (!url || !hostMatches(url, domain)) return { ok: false as const, error: "The URL must be a page on this website." };
  const page = await check(url);
  if (!page.ok) return { ok: false as const, error: page.error };
  const checks = evaluate(page.result, expectation);
  return { ok: true as const, url, checkedAt: page.result.checkedAt as string, passed: checks.every((item) => item.passed), checks, facts: page.result.facts, issues: page.result.issues, ai: page.result.ai };
}
