/**
 * Graded website report. Pure functions over the HTML and headers of the crawled pages.
 * Every check names what was found and how to fix it. Nothing is estimated.
 */
import { pageMeta } from "./toolbox.ts";

export const CATEGORIES = ["On-page SEO", "Links", "Usability", "Performance", "Social"] as const;
export type Category = (typeof CATEGORIES)[number];
export type Impact = "high" | "medium" | "low";
export type CrawledPage = { url: string; status: number; html: string; headers: Record<string, string>; ms: number };
export type SiteSignals = { robotsTxt: boolean | null; sitemap: boolean | null };

/** The result of one check on one page: `problem` is null when the page passes. */
type Result = { problem: string | null };
type PageContext = { page: CrawledPage; html: string; tags: string[]; meta: ReturnType<typeof pageMeta>; links: Array<{ href: URL; label: string }>; words: number };
type Rule = { id: string; category: Category; impact: Impact; name: string; fix: string[]; test: (context: PageContext) => Result };

const attribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((value) => value !== undefined) ?? null;
const ok: Result = { problem: null };
const when = (failed: unknown, problem: string): Result => (failed ? { problem } : ok);
const named = (tags: string[], name: string) => tags.filter((tag) => new RegExp(`^<${name}\\b`, "i").test(tag));
const metaContent = (tags: string[], key: string) => { const tag = named(tags, "meta").find((item) => (attribute(item, "name") ?? attribute(item, "property"))?.toLowerCase() === key); return tag ? attribute(tag, "content")?.trim() ?? "" : ""; };
const rel = (tags: string[], value: string) => named(tags, "link").filter((tag) => (attribute(tag, "rel") ?? "").toLowerCase().split(/\s+/).includes(value));
const SOCIAL = /(^|\.)(facebook\.com|instagram\.com|linkedin\.com|twitter\.com|x\.com|youtube\.com|tiktok\.com|pinterest\.com)$/i;
const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();

const RULES: Rule[] = [
  { id: "title", category: "On-page SEO", impact: "high", name: "Page title", fix: ["Add one <title> tag inside <head>.", "Describe the page and put its main keyword near the start.", "In WordPress, set it in your SEO plugin under 'SEO title'."], test: ({ meta }) => when(!meta.title, "The page has no title.") },
  { id: "title-length", category: "On-page SEO", impact: "medium", name: "Title length", fix: ["Keep the title between 10 and 60 characters.", "Put the important words first, because Google may cut off the rest."], test: ({ meta }) => when(meta.title && (meta.title.length < 10 || meta.title.length > 60), `The title is ${meta.title.length} characters.`) },
  { id: "description", category: "On-page SEO", impact: "high", name: "Meta description", fix: ["Add <meta name=\"description\" content=\"…\"> inside <head>.", "Summarise the page and give a reason to click.", "In WordPress, set it in your SEO plugin under 'Meta description'."], test: ({ meta }) => when(!meta.description.trim(), "The page has no meta description.") },
  { id: "description-length", category: "On-page SEO", impact: "low", name: "Description length", fix: ["Keep the description between 50 and 160 characters."], test: ({ meta }) => when(meta.description && (meta.description.length < 50 || meta.description.length > 160), `The description is ${meta.description.length} characters.`) },
  { id: "h1", category: "On-page SEO", impact: "high", name: "One main heading (H1)", fix: ["Use exactly one <h1> that says what the page is about.", "Change any other main headings to <h2>."], test: ({ html }) => { const count = (html.match(/<h1\b/gi) ?? []).length; return when(count !== 1, count ? `The page has ${count} H1 headings.` : "The page has no H1 heading."); } },
  { id: "h2", category: "On-page SEO", impact: "low", name: "Subheadings", fix: ["Split the content into sections with <h2> headings that describe each one."], test: ({ html, words }) => when(words > 150 && !/<h2\b/i.test(html), "The page has no H2 subheadings.") },
  { id: "words", category: "On-page SEO", impact: "medium", name: "Amount of text", fix: ["Answer the visitor's questions about this topic in more detail.", "Add useful sections such as benefits, steps, prices or FAQs. Do not pad the text."], test: ({ words }) => when(words < 300, `Only ${words} words of visible text.`) },
  { id: "indexable", category: "On-page SEO", impact: "high", name: "Search engines may index the page", fix: ["Remove 'noindex' from the robots meta tag and the X-Robots-Tag header.", "In WordPress, untick 'Discourage search engines' under Settings → Reading."], test: ({ tags, page }) => when(/\b(noindex|none)\b/i.test(`${metaContent(tags, "robots")} ${page.headers["x-robots-tag"] ?? ""}`), "The page is set to noindex.") },
  { id: "canonical", category: "On-page SEO", impact: "medium", name: "Canonical address", fix: ["Add <link rel=\"canonical\" href=\"https://…\"> with the preferred address of this page."], test: ({ tags }) => when(!rel(tags, "canonical").length, "No canonical tag.") },
  { id: "lang", category: "On-page SEO", impact: "low", name: "Page language", fix: ["Add the language to the first tag, for example <html lang=\"en\">."], test: ({ tags }) => when(!named(tags, "html").some((tag) => attribute(tag, "lang")), "No language is declared.") },
  { id: "alt", category: "On-page SEO", impact: "medium", name: "Image alt text", fix: ["Describe each meaningful image in its alt attribute.", "Use alt=\"\" only for decorative images.", "In WordPress, edit the image in the Media Library and fill 'Alternative text'."], test: ({ tags }) => { const count = named(tags, "img").filter((tag) => attribute(tag, "alt") === null && !/\salt(\s|\/|>)/i.test(tag)).length; return when(count, `${count} image(s) have no alt text.`); } },
  { id: "schema", category: "On-page SEO", impact: "low", name: "Structured data", fix: ["Add JSON-LD such as Organization, Article, Product or FAQ.", "Use the Schema Generator under All SEO tools."], test: ({ page, tags }) => when(!/application\/ld\+json/i.test(page.html) && !tags.some((tag) => /\sitemscope\b/i.test(tag)), "No structured data found.") },

  { id: "internal-links", category: "Links", impact: "medium", name: "Internal links", fix: ["Link to at least three related pages on your site from the page text, menu or footer."], test: ({ links, page }) => { const host = new URL(page.url).hostname.replace(/^www\./, ""); const count = links.filter((link) => { const target = link.href.hostname.replace(/^www\./, ""); return target === host || target.endsWith(`.${host}`); }).length; return when(count < 3, `Only ${count} internal link(s).`); } },
  { id: "link-text", category: "Links", impact: "medium", name: "Links have text", fix: ["Give every link visible text, an aria-label, or an image with alt text.", "Say where the link goes instead of 'click here'."], test: ({ links }) => { const count = links.filter((link) => !link.label).length; return when(count, `${count} link(s) have no text.`); } },
  { id: "link-count", category: "Links", impact: "low", name: "Number of links", fix: ["Remove repeated or unimportant links so key pages stand out."], test: ({ links }) => when(links.length > 200, `${links.length} links on one page.`) },
  { id: "url", category: "Links", impact: "low", name: "Readable address", fix: ["Use short lowercase words separated by hyphens.", "Redirect the old address to the new one with a 301 redirect."], test: ({ page }) => { const path = new URL(page.url).pathname; return when(/[A-Z_]|%20/.test(path) || path.length > 100, "The address has capitals, underscores, spaces or is very long."); } },

  { id: "viewport", category: "Usability", impact: "high", name: "Mobile viewport", fix: ["Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> inside <head>."], test: ({ tags }) => when(!metaContent(tags, "viewport"), "No viewport tag, so phones show a desktop-width page.") },
  { id: "zoom", category: "Usability", impact: "medium", name: "Visitors can zoom", fix: ["Remove user-scalable=no and maximum-scale=1 from the viewport tag."], test: ({ tags }) => when(/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?(?![\d.])/i.test(metaContent(tags, "viewport")), "Zooming is blocked.") },
  { id: "icon", category: "Usability", impact: "low", name: "Website icon", fix: ["Add <link rel=\"icon\" href=\"/favicon.png\">.", "In WordPress, set it under Appearance → Customise → Site identity."], test: ({ tags }) => when(!rel(tags, "icon").length && !rel(tags, "apple-touch-icon").length, "No website icon is declared.") },
  { id: "image-size", category: "Usability", impact: "low", name: "Image dimensions", fix: ["Add width and height attributes to images so the layout does not jump while loading."], test: ({ tags }) => { const count = named(tags, "img").filter((tag) => attribute(tag, "width") === null || attribute(tag, "height") === null).length; return when(count, `${count} image(s) have no width and height.`); } },
  { id: "https", category: "Usability", impact: "high", name: "Secure connection (HTTPS)", fix: ["Install an SSL certificate with your host.", "Redirect every HTTP address to HTTPS."], test: ({ page }) => when(!page.url.startsWith("https:"), "The page is served without HTTPS.") },
  { id: "old-tags", category: "Usability", impact: "low", name: "Modern HTML", fix: ["Replace <font>, <center> and <marquee> with CSS."], test: ({ html }) => when(/<(font|center|marquee|blink)\b/i.test(html), "Outdated HTML tags are used.") },

  { id: "response", category: "Performance", impact: "high", name: "Page download time", fix: ["Turn on page caching and use a CDN.", "Upgrade slow hosting and remove heavy plugins.", "Run a PageSpeed test for browser loading details."], test: ({ page }) => when(page.ms > 1500, `The HTML took ${(page.ms / 1000).toFixed(1)} seconds to download from our server.`) },
  { id: "weight", category: "Performance", impact: "medium", name: "HTML size", fix: ["Remove unused code and large inline scripts or styles.", "Split very long pages."], test: ({ page }) => { const kb = Math.round(new TextEncoder().encode(page.html).length / 1024); return when(kb > 250, `The HTML is ${kb} KB.`); } },
  { id: "compression", category: "Performance", impact: "medium", name: "Compression", fix: ["Turn on Brotli or Gzip in your server, CDN or caching plugin."], test: ({ page }) => when(!/br|gzip|zstd|deflate/i.test(page.headers["content-encoding"] ?? ""), "The page was sent without compression.") },
  { id: "scripts", category: "Performance", impact: "medium", name: "Number of scripts", fix: ["Remove unused plugins and tracking scripts.", "Combine scripts and load them with defer."], test: ({ tags }) => { const count = named(tags, "script").filter((tag) => attribute(tag, "src")).length; return when(count > 20, `${count} script files.`); } },
  { id: "styles", category: "Performance", impact: "low", name: "Number of style files", fix: ["Combine CSS files and remove styles you do not use."], test: ({ tags }) => { const count = rel(tags, "stylesheet").length; return when(count > 8, `${count} style files.`); } },
  { id: "lazy", category: "Performance", impact: "low", name: "Lazy-loaded images", fix: ["Add loading=\"lazy\" to images further down the page. Do not add it to the top image."], test: ({ tags }) => { const count = named(tags, "img").slice(3).filter((tag) => attribute(tag, "loading")?.toLowerCase() !== "lazy").length; return when(count > 3, `${count} lower images load immediately.`); } },

  { id: "og-title", category: "Social", impact: "medium", name: "Share title (Open Graph)", fix: ["Add <meta property=\"og:title\" content=\"…\">.", "Most WordPress SEO plugins set this under 'Social'."], test: ({ tags }) => when(!metaContent(tags, "og:title"), "No og:title tag.") },
  { id: "og-description", category: "Social", impact: "low", name: "Share description", fix: ["Add <meta property=\"og:description\" content=\"…\">."], test: ({ tags }) => when(!metaContent(tags, "og:description"), "No og:description tag.") },
  { id: "og-image", category: "Social", impact: "medium", name: "Share image", fix: ["Add <meta property=\"og:image\" content=\"https://…\">.", "Use an image about 1200 × 630 pixels."], test: ({ tags }) => when(!metaContent(tags, "og:image"), "No og:image tag, so shared links may have no picture.") },
  { id: "x-card", category: "Social", impact: "low", name: "X (Twitter) card", fix: ["Add <meta name=\"twitter:card\" content=\"summary_large_image\">."], test: ({ tags }) => when(!metaContent(tags, "twitter:card"), "No twitter:card tag.") },
  { id: "profiles", category: "Social", impact: "low", name: "Links to social profiles", fix: ["Link to your business profiles, for example in the footer."], test: ({ links }) => when(!links.some((link) => SOCIAL.test(link.href.hostname)), "No links to social profiles.") },
];

function read(page: CrawledPage): PageContext {
  const noComments = page.html.replace(/<!--[\s\S]*?-->/g, " ");
  // Code inside scripts and styles is not page markup.
  const html = noComments.replace(/(<(script|style|noscript|template)\b[^>]*>)[\s\S]*?(<\/\2\s*>)/gi, "$1$3");
  const tags: string[] = html.match(/<(?:html|meta|link|img|script)\b[^>]*>/gi) ?? [];
  const links = [...html.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a>/gi)].flatMap(([, open, inner]) => {
    const target = attribute(open, "href");
    if (!target || /^(#|javascript:|mailto:|tel:)/i.test(target)) return [];
    try {
      const href = new URL(target.replace(/&amp;/g, "&"), page.url);
      const label = textOf(inner) || attribute(open, "aria-label") || attribute(open, "title") || (inner.match(/<img\b[^>]*>/i) ? attribute(inner.match(/<img\b[^>]*>/i)![0], "alt") : null) || (/<title>[^<]+<\/title>/i.test(inner) ? "icon" : "");
      return /^https?:$/.test(href.protocol) ? [{ href, label: label.trim() }] : [];
    } catch { return []; }
  });
  const body = html.match(/<body\b[^>]*>([\s\S]*)/i)?.[1] ?? html;
  const text = textOf(body.replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " "));
  return { page, html, tags, meta: pageMeta(html), links, words: text ? text.split(" ").length : 0 };
}

const WEIGHT: Record<Impact, number> = { high: 3, medium: 2, low: 1 };
export function letterGrade(score: number) {
  const steps: Array<[number, string]> = [[95, "A+"], [90, "A"], [85, "A-"], [80, "B+"], [75, "B"], [70, "B-"], [65, "C+"], [60, "C"], [55, "C-"], [50, "D+"], [40, "D"]];
  return steps.find(([least]) => score >= least)?.[1] ?? "F";
}

type Outcome = { id: string; category: Category; impact: Impact; name: string; fix: string[]; passed: number; checked: number; failures: Array<{ url: string; problem: string }> };

function score(outcomes: Outcome[]) {
  const total = outcomes.reduce((sum, item) => sum + WEIGHT[item.impact], 0);
  return total ? Math.round((outcomes.reduce((sum, item) => sum + WEIGHT[item.impact] * (item.passed / item.checked), 0) / total) * 100) : 0;
}

export function gradeWebsite(pages: CrawledPage[], site: SiteSignals) {
  if (!pages.length) throw new Error("No pages to grade.");
  const contexts = pages.map(read);
  const outcomes: Outcome[] = RULES.map(({ id, category, impact, name, fix, test }) => {
    const failures = contexts.flatMap((context) => { const { problem } = test(context); return problem ? [{ url: context.page.url, problem }] : []; });
    return { id, category, impact, name, fix, checked: contexts.length, passed: contexts.length - failures.length, failures };
  });
  // Checks about the whole website are counted once, and left out when they could not be read.
  const origin = new URL(pages[0].url).origin;
  const siteCheck = (id: string, name: string, found: boolean | null, problem: string, fix: string[]) => {
    if (found !== null) outcomes.push({ id, category: "On-page SEO", impact: "medium", name, fix, checked: 1, passed: found ? 1 : 0, failures: found ? [] : [{ url: origin, problem }] });
  };
  siteCheck("robots", "robots.txt", site.robotsTxt, "No robots.txt file.", ["Publish /robots.txt and list your sitemap in it.", "Use the robots.txt tool in the Technical toolkit."]);
  siteCheck("sitemap", "XML sitemap", site.sitemap, "No XML sitemap found.", ["Publish /sitemap.xml, for example with your SEO plugin.", "Submit it in Google Search Console."]);
  const duplicates = new Map<string, string[]>();
  for (const context of contexts) if (context.meta.title) duplicates.set(context.meta.title, [...(duplicates.get(context.meta.title) ?? []), context.page.url]);
  if (contexts.length > 1) {
    const failures = [...duplicates].flatMap(([title, urls]) => (urls.length > 1 ? urls.map((url) => ({ url, problem: `Shares the title “${title.slice(0, 80)}” with ${urls.length - 1} other page(s).` })) : []));
    outcomes.push({ id: "duplicate-title", category: "On-page SEO", impact: "medium", name: "Unique titles", fix: ["Give every page its own title that describes only that page."], checked: contexts.length, passed: contexts.length - failures.length, failures });
  }

  const categories = CATEGORIES.map((name) => { const value = score(outcomes.filter((item) => item.category === name)); return { name, score: value, grade: letterGrade(value) }; });
  const overall = Math.round(categories.reduce((sum, item) => sum + item.score, 0) / categories.length);
  const issues = outcomes.filter((item) => item.failures.length)
    .sort((a, b) => WEIGHT[b.impact] - WEIGHT[a.impact] || b.failures.length - a.failures.length)
    .map(({ id, category, impact, name, fix, failures, checked }) => ({ id, category, impact, name, fix, failures, checked }));
  const pageResults = contexts.map((context) => {
    const found = outcomes.flatMap((item) => item.failures.filter((failure) => failure.url === context.page.url && !["robots", "sitemap"].includes(item.id)).map((failure) => ({ id: item.id, name: item.name, impact: item.impact, problem: failure.problem })));
    const value = score(RULES.map((rule) => ({ ...rule, checked: 1, passed: found.some((item) => item.id === rule.id) ? 0 : 1, failures: [] })));
    return { url: context.page.url, status: context.page.status, title: context.meta.title, description: context.meta.description, words: context.words, links: context.links.length, milliseconds: context.page.ms, score: value, grade: letterGrade(value), issues: found };
  });
  return { score: overall, grade: letterGrade(overall), categories, issues, passed: outcomes.filter((item) => !item.failures.length).map(({ id, category, name }) => ({ id, category, name })), pages: pageResults };
}
export type GradeReport = ReturnType<typeof gradeWebsite>;
