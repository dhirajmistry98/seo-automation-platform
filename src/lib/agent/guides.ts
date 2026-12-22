/** Maps audit rule ids to the kind of change that fixes them and how to implement it in WordPress or in source code. */
export const CHANGE_KINDS = ["meta_title", "meta_description", "canonical", "robots", "schema", "alt_text", "redirect", "content", "heading", "internal_link", "robots_txt", "sitemap"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];
export const isChangeKind = (value: unknown): value is ChangeKind => typeof value === "string" && (CHANGE_KINDS as readonly string[]).includes(value);

/** Kinds the SEO Studio WordPress plugin can apply and roll back. */
export const WORDPRESS_KINDS: readonly ChangeKind[] = CHANGE_KINDS;

type Guide = { kind?: ChangeKind; match: RegExp; wordpress: string; code: string };
const GUIDES: Guide[] = [
  { kind: "meta_title", match: /^metadata\.title_/, wordpress: "Set the SEO title for the post/page (one unique title of roughly 30-60 characters that matches the page's topic).", code: "Edit the page's <title> (Next.js: `metadata.title` / `generateMetadata`; other stacks: the document head template). Keep one <title> per page." },
  { kind: "meta_description", match: /^metadata\.description_/, wordpress: "Set the meta description for the post/page (unique, roughly 70-160 characters, summarising the page).", code: "Edit the meta description (Next.js: `metadata.description`; other stacks: `<meta name=\"description\">` in the head). One per page." },
  { kind: "canonical", match: /^technical\.canonical/, wordpress: "Set the canonical URL to the preferred absolute https URL of this page.", code: "Emit `<link rel=\"canonical\" href=\"https://…\">` with the absolute preferred URL (Next.js: `alternates.canonical`)." },
  { kind: "robots", match: /^technical\.(noindex|nofollow|robots)$/, wordpress: "Review the page's robots directives and remove noindex/nofollow only if the page should be indexed.", code: "Review `<meta name=\"robots\">` / `X-Robots-Tag` for this page; remove noindex/nofollow only if the page should be indexed." },
  { kind: "schema", match: /^schema\./, wordpress: "Add or fix JSON-LD structured data that matches the visible page content.", code: "Add a `<script type=\"application/ld+json\">` block with valid JSON-LD matching visible content." },
  { kind: "alt_text", match: /^images\.alt_/, wordpress: "Write descriptive alt text for the image attachment (empty alt only for decorative images).", code: "Add a descriptive `alt` attribute to each `<img>`; use `alt=\"\"` only for decorative images." },
  { kind: "heading", match: /^headings\./, wordpress: "Fix the heading structure in the post content: exactly one H1, no skipped levels, no empty headings.", code: "Fix the heading hierarchy in the page template/content: one `<h1>`, sequential levels, no empty headings." },
  { kind: "internal_link", match: /^(internal|links)\./, wordpress: "Fix or add internal links in the post content (working URL, descriptive anchor text).", code: "Fix or add internal links in the page content/components (working URL, descriptive anchor, no javascript: links)." },
  { kind: "redirect", match: /^technical\.(redirect|http_error)/, wordpress: "Create a 301 redirect from the old URL to the final destination, avoiding chains.", code: "Add a permanent (301/308) redirect to the final URL in the framework or server config (Next.js: `redirects()` in next.config)." },
  { kind: "sitemap", match: /^technical\.sitemap/, wordpress: "Enable the WordPress core sitemap (or fix the SEO plugin's sitemap) so it lists only canonical, indexable URLs.", code: "Generate an XML sitemap containing only canonical 200 indexable URLs (Next.js: `app/sitemap.ts`) and reference it in robots.txt." },
  { kind: "robots_txt", match: /^technical\.robots_missing$/, wordpress: "Provide a robots.txt that allows crawling and lists the sitemap.", code: "Serve /robots.txt allowing crawling and listing the sitemap (Next.js: `app/robots.ts`)." },
  { kind: "content", match: /^content\./, wordpress: "Revise the post content to resolve the issue (expand thin content, remove placeholder text, differentiate duplicates).", code: "Revise the page copy in its source file/CMS entry to resolve the issue." },
];

export function guideFor(ruleId: string) {
  const guide = GUIDES.find((item) => item.match.test(ruleId));
  return guide ? { kind: guide.kind, wordpress: guide.wordpress, code: guide.code } : { kind: undefined, wordpress: "Review the evidence and fix it in the page content or SEO plugin settings.", code: "Review the evidence and fix it in the page template, content or server configuration." };
}

/** Plain-language steps for a coding agent. Contains no secrets and only the user's approved values. */
export function codeInstructions(kind: ChangeKind, target: { url?: string; file?: string }, after: unknown, rationale: string) {
  const where = target.file ? `in ${target.file}` : target.url ? `for the page ${target.url}` : "on the site";
  const value = typeof after === "string" ? after : JSON.stringify(after);
  const base = GUIDES.find((guide) => guide.kind === kind)?.code ?? "Implement the change.";
  return [`Change: ${kind} ${where}.`, `New value: ${value}`, `How: ${base}`, `Why: ${rationale}`, "Steps: locate the source of this page, make the smallest change, run the project's tests and build, open a pull request, then record it with record_pull_request. After it is deployed call verify_change."].join("\n");
}
