/**
 * Graded website report. Pure functions over the HTML and headers of the crawled pages.
 * Every check names what was found and how to fix it. Nothing is estimated.
 */
import { pageMeta } from "./toolbox.ts";
import { compareText } from "../compare.ts";

export const CATEGORIES = ["On-page SEO", "GEO", "Links", "Usability", "Performance", "Social"] as const;
export type Category = (typeof CATEGORIES)[number];
export type Impact = "high" | "medium" | "low";
export type CrawledPage = { url: string; status: number; html: string; headers: Record<string, string>; ms: number };
export type SiteSignals = { robotsTxt: boolean | null; sitemap: boolean | null; llmsTxt: boolean | null; /** AI crawlers that robots.txt blocks, or null when robots.txt could not be read. */ aiBlocked: string[] | null; robotsText?: string };

/** The result of one check on one page: `problem` is null when the page passes. */
type Result = { problem: string | null; suggestion?: string };
type PageContext = { page: CrawledPage; html: string; tags: string[]; meta: ReturnType<typeof pageMeta>; links: Array<{ href: URL; label: string }>; words: number; text: string };
/** `site` rules are about the whole website, such as a footer link: they pass if any page checked has it, and are reported once. */
type Rule = { id: string; category: Category; impact: Impact; name: string; why: string; fix: string[]; test: (context: PageContext) => Result; site?: true };

const attribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((value) => value !== undefined) ?? null;
const ok: Result = { problem: null };
const when = (failed: unknown, problem: string, suggestion?: string | null): Result => (failed ? { problem, ...(suggestion ? { suggestion } : {}) } : ok);
const named = (tags: string[], name: string) => tags.filter((tag) => new RegExp(`^<${name}\\b`, "i").test(tag));
const metaContent = (tags: string[], key: string) => { const tag = named(tags, "meta").find((item) => (attribute(item, "name") ?? attribute(item, "property"))?.toLowerCase() === key); return tag ? attribute(tag, "content")?.trim() ?? "" : ""; };
const rel = (tags: string[], value: string) => named(tags, "link").filter((tag) => (attribute(tag, "rel") ?? "").toLowerCase().split(/\s+/).includes(value));
export const NETWORKS = [
  { name: "Facebook", host: /(^|\.)(facebook\.com|fb\.com)$/i },
  { name: "Instagram", host: /(^|\.)instagram\.com$/i },
  { name: "LinkedIn", host: /(^|\.)linkedin\.com$/i },
  { name: "X (Twitter)", host: /(^|\.)(twitter\.com|x\.com)$/i },
  { name: "YouTube", host: /(^|\.)(youtube\.com|youtu\.be)$/i },
  { name: "TikTok", host: /(^|\.)tiktok\.com$/i },
  { name: "Pinterest", host: /(^|\.)pinterest\.[a-z.]+$/i },
  { name: "WhatsApp", host: /(^|\.)(wa\.me|whatsapp\.com)$/i },
] as const;
/** The network a link is a profile or page on. Share buttons and bare home pages do not count. */
export function socialNetwork(url: URL) {
  const network = NETWORKS.find((item) => item.host.test(url.hostname));
  if (!network) return null;
  const path = url.pathname.replace(/\/+$/, "");
  const sharing = /\/(sharer|share|intent|dialog|plugins|login|tr)(\/|\.php|$)/i.test(url.pathname) || /[?&](u|url|text|share)=/i.test(url.search);
  return sharing || (path === "" && network.name !== "WhatsApp") ? null : network.name;
}
const clip = (value: string, max: number) => { if (value.length <= max) return value; const cut = value.slice(0, max - 1); return `${cut.slice(0, cut.lastIndexOf(" ") > 20 ? cut.lastIndexOf(" ") : max - 1).replace(/[\s,;:–-]+$/, "")}…`; };
const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const brandOf = (url: string) => { const label = new URL(url).hostname.replace(/^www\./, "").split(".")[0]; return label.charAt(0).toUpperCase() + label.slice(1); };
const heading = (html: string, level: number) => (html.match(new RegExp(`<h${level}\\b[^>]*>([\\s\\S]*?)</h${level}>`, "i"))?.[1] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** A title built from what the page already says, within the length Google shows. */
const titleFor = ({ page, html, meta }: PageContext) => { const base = heading(html, 1) || meta.ogTitle || brandOf(page.url); return clip(base.toLowerCase().includes(brandOf(page.url).toLowerCase()) ? base : `${base} | ${brandOf(page.url)}`, 60); };
/** A description taken from the first real paragraph, never from menus or other page chrome. */
const descriptionFor = ({ html }: PageContext) => {
  for (const [, inner] of html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const text = textOf(inner);
    if (text.split(" ").length >= 12) return clip(text, 155);
  }
  return null;
};
const altFor = (src: string) => { const name = decodeURIComponent(src.split("?")[0].split("/").pop() ?? "").replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").replace(/\b\d{2,}x\d{2,}\b|\b\d+\b/g, " ").replace(/\s+/g, " ").trim(); return name ? name.charAt(0).toUpperCase() + name.slice(1) : "Describe this image"; };
const origin = (url: string) => new URL(url).origin;
const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();

const WP = "On WordPress: open the page, then use your SEO plugin's box under the editor (Yoast SEO, Rank Math or AIOSEO).";
const RULES: Rule[] = [
  { id: "title", category: "On-page SEO", impact: "high", name: "Page title", why: "The title is the blue headline in Google results and the strongest on-page signal for what the page is about.", fix: ["Add one <title> tag inside <head>.", "Describe the page and put its main keyword near the start.", WP], test: (c) => when(!c.meta.title, "The page has no title.", `<title>${esc(titleFor(c))}</title>`) },
  { id: "title-length", category: "On-page SEO", impact: "medium", name: "Title length", why: "Google cuts off titles longer than about 60 characters, and very short ones waste the chance to say what the page offers.", fix: ["Keep the title between 10 and 60 characters.", "Put the important words first.", WP], test: (c) => when(c.meta.title && (c.meta.title.length < 10 || c.meta.title.length > 60), `The title is ${c.meta.title.length} characters: “${c.meta.title.slice(0, 80)}”`, `<title>${esc(titleFor(c))}</title>`) },
  { id: "description", category: "On-page SEO", impact: "high", name: "Meta description", why: "The description is the grey text under your title in Google. A good one gets more people to click.", fix: ["Add a meta description inside <head>.", "Summarise the page and give a reason to click.", WP], test: (c) => { const text = descriptionFor(c); return when(!c.meta.description.trim(), "The page has no meta description.", text ? `<meta name="description" content="${esc(text)}">` : null); } },
  { id: "description-length", category: "On-page SEO", impact: "low", name: "Description length", why: "Descriptions over about 160 characters are cut off, and very short ones give little reason to click.", fix: ["Keep the description between 50 and 160 characters.", WP], test: (c) => { const text = descriptionFor(c); return when(c.meta.description && (c.meta.description.length < 50 || c.meta.description.length > 160), `The description is ${c.meta.description.length} characters.`, text ? `<meta name="description" content="${esc(text)}">` : null); } },
  { id: "h1", category: "On-page SEO", impact: "high", name: "One main heading (H1)", why: "The H1 tells visitors and search engines the main topic of the page. Pages should have exactly one.", fix: ["Use exactly one <h1> that says what the page is about.", "Change any other main headings to <h2>."], test: (c) => { const count = (c.html.match(/<h1\b/gi) ?? []).length; return when(count !== 1, count ? `The page has ${count} H1 headings.` : "The page has no H1 heading.", count ? null : `<h1>${esc(c.meta.title || titleFor(c))}</h1>`); } },
  { id: "h2", category: "On-page SEO", impact: "low", name: "Subheadings", why: "Subheadings break the text into sections that are easier to read and that search engines can match to questions.", fix: ["Split the content into sections with <h2> headings that describe each one."], test: ({ html, words }) => when(words > 150 && !/<h2\b/i.test(html), "The page has no H2 subheadings.") },
  { id: "words", category: "On-page SEO", impact: "medium", name: "Amount of text", why: "Pages with very little text rarely answer a visitor's question fully, so they struggle to rank.", fix: ["Answer the visitor's questions about this topic in more detail.", "Add useful sections such as benefits, steps, prices or FAQs. Do not pad the text."], test: ({ words }) => when(words < 300, `Only ${words} words of visible text.`) },
  { id: "indexable", category: "On-page SEO", impact: "high", name: "Search engines may index the page", why: "A noindex rule tells Google to leave the page out of search results completely.", fix: ["Remove 'noindex' from the robots meta tag and the X-Robots-Tag header.", "On WordPress, untick 'Discourage search engines from indexing this site' under Settings → Reading."], test: ({ tags, page }) => when(/\b(noindex|none)\b/i.test(`${metaContent(tags, "robots")} ${page.headers["x-robots-tag"] ?? ""}`), "The page is set to noindex.", '<meta name="robots" content="index, follow">') },
  { id: "canonical", category: "On-page SEO", impact: "medium", name: "Canonical address", why: "The canonical tag tells Google which address is the main one when the same page can be reached in several ways.", fix: ["Add a canonical tag with the preferred address of this page.", WP], test: ({ tags, page }) => when(!rel(tags, "canonical").length, "No canonical tag.", `<link rel="canonical" href="${esc(page.url.split(/[?#]/)[0])}">`) },
  { id: "lang", category: "On-page SEO", impact: "low", name: "Page language", why: "The language helps search engines show the page to the right audience and helps screen readers pronounce it.", fix: ["Add the language to the first tag.", "On WordPress this comes from Settings → General → Site Language."], test: ({ tags }) => when(!named(tags, "html").some((tag) => attribute(tag, "lang")), "No language is declared.", '<html lang="en">') },
  { id: "alt", category: "On-page SEO", impact: "medium", name: "Image alt text", why: "Alt text lets blind visitors and search engines understand an image. It also helps the image appear in Google Images.", fix: ["Describe each meaningful image in its alt attribute.", "Use alt=\"\" only for decorative images.", "On WordPress, open Media → the image → 'Alternative text'."], test: ({ tags }) => { const missing = named(tags, "img").filter((tag) => attribute(tag, "alt") === null && !/\salt(\s|\/|>)/i.test(tag)); return when(missing.length, `${missing.length} image(s) have no alt text.`, missing.slice(0, 4).map((tag) => { const src = attribute(tag, "src") ?? attribute(tag, "data-src") ?? ""; return `<img src="${esc(src)}" alt="${esc(altFor(src))}">`; }).join("\n")); } },
  { id: "schema", category: "On-page SEO", impact: "low", name: "Structured data", why: "Structured data labels what the page is, which can unlock rich results such as ratings, prices and FAQs.", fix: ["Add JSON-LD that matches the page, such as Organization, Article, Product or FAQ.", "Use the Schema Generator under All SEO tools."], test: ({ page, tags }) => when(!/application\/ld\+json/i.test(page.html) && !tags.some((tag) => /\sitemscope\b/i.test(tag)), "No structured data found.") },

  { id: "geo-schema", site: true, category: "GEO", impact: "medium", name: "Business identity in structured data", why: "AI answers cite sources they can identify. Organization or WebSite markup tells them who is behind the site.", fix: ["Add Organization (or LocalBusiness) JSON-LD with your name, logo and profiles.", "Use the Schema Generator under All SEO tools."], test: ({ page }) => when(!/"@type"\s*:\s*\[?\s*"(Organization|LocalBusiness|Corporation|Store|WebSite|Person)/i.test(page.html), "No Organization, LocalBusiness or WebSite markup.", `<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "Organization",\n  "name": "${esc(brandOf(page.url))}",\n  "url": "${origin(page.url)}/",\n  "logo": "${origin(page.url)}/logo.png",\n  "sameAs": ["https://www.facebook.com/yourpage", "https://www.instagram.com/yourpage"]\n}\n</script>`) },
  { id: "geo-questions", category: "GEO", impact: "low", name: "Questions answered on the page", why: "AI assistants and Google often quote pages that answer a question directly under a question-style heading.", fix: ["Add an FAQ section with real customer questions as <h2> or <h3> headings.", "Answer each in one or two clear sentences, then add FAQ structured data."], test: ({ html }) => when(!/<h[2-4]\b[^>]*>[^<]*(\?|\b(how|what|why|when|which|can|do|does|is)\b)[^<]*<\/h[2-4]>/i.test(html), "No question-style headings.", `<h2>What is ${esc(heading(html, 1) || "this")}?</h2>\n<p>Answer in one or two clear sentences.</p>`) },
  { id: "geo-author", category: "GEO", impact: "low", name: "Author and date", why: "Named authors and dates are trust signals that AI answers and Google use to judge whether content is reliable and current.", fix: ["Show who wrote or reviewed the page and when it was last updated.", "Add an author meta tag or Article markup with author and dateModified."], test: ({ tags, html }) => when(!metaContent(tags, "author") && !/datePublished|dateModified|<time\b/i.test(html), "No author or date found.", '<meta name="author" content="Your name or team">') },

  { id: "internal-links", category: "Links", impact: "medium", name: "Internal links", why: "Internal links help visitors move around and help Google find and rank your other pages.", fix: ["Link to at least three related pages on your site from the page text, menu or footer."], test: ({ links, page }) => { const host = new URL(page.url).hostname.replace(/^www\./, ""); const count = links.filter((link) => { const target = link.href.hostname.replace(/^www\./, ""); return target === host || target.endsWith(`.${host}`); }).length; return when(count < 3, `Only ${count} internal link(s).`); } },
  { id: "link-text", category: "Links", impact: "medium", name: "Links have text", why: "A link with no text gives visitors, screen readers and Google no clue where it leads.", fix: ["Give every link visible text, an aria-label, or an image with alt text.", "Say where the link goes instead of 'click here'."], test: ({ links }) => { const empty = links.filter((link) => !link.label); return when(empty.length, `${empty.length} link(s) have no text, for example ${empty.slice(0, 3).map((link) => link.href.pathname).join(", ")}`); } },
  { id: "link-count", category: "Links", impact: "low", name: "Number of links", why: "Hundreds of links on one page dilute the importance of each one.", fix: ["Remove repeated or unimportant links so key pages stand out."], test: ({ links }) => when(links.length > 200, `${links.length} links on one page.`) },
  { id: "url", category: "Links", impact: "low", name: "Readable address", why: "Short lowercase addresses are easier to share and understand, and avoid duplicate versions of the same page.", fix: ["Use short lowercase words separated by hyphens.", "Redirect the old address to the new one with a 301 redirect."], test: ({ page }) => { const path = new URL(page.url).pathname; return when(/[A-Z_]|%20/.test(path) || path.length > 100, "The address has capitals, underscores, spaces or is very long."); } },

  { id: "viewport", category: "Usability", impact: "high", name: "Mobile viewport", why: "Most searches happen on phones. Without this tag phones show a tiny desktop page and Google treats it as not mobile-friendly.", fix: ["Add the viewport tag inside <head>.", "On WordPress, a modern theme already includes it. Check that your theme is up to date."], test: ({ tags }) => when(!metaContent(tags, "viewport"), "No viewport tag, so phones show a desktop-width page.", '<meta name="viewport" content="width=device-width, initial-scale=1">') },
  { id: "zoom", category: "Usability", impact: "medium", name: "Visitors can zoom", why: "Blocking zoom stops people with poor eyesight from reading the page. It fails accessibility rules.", fix: ["Remove user-scalable=no and maximum-scale=1 from the viewport tag."], test: ({ tags }) => when(/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?(?![\d.])/i.test(metaContent(tags, "viewport")), "Zooming is blocked.", '<meta name="viewport" content="width=device-width, initial-scale=1">') },
  { id: "icon", category: "Usability", impact: "low", name: "Website icon", why: "The icon appears in browser tabs, bookmarks and Google results on phones. A missing one looks unfinished.", fix: ["Add an icon link in <head>.", "On WordPress, set it under Appearance → Customize → Site Identity → Site Icon."], test: ({ tags }) => when(!rel(tags, "icon").length && !rel(tags, "apple-touch-icon").length, "No website icon is declared.", '<link rel="icon" href="/favicon.png" type="image/png">') },
  { id: "image-size", category: "Usability", impact: "low", name: "Image dimensions", why: "Without width and height the page jumps around while images load, which annoys visitors and hurts Core Web Vitals.", fix: ["Add width and height attributes that match the image's real size."], test: ({ tags }) => { const count = named(tags, "img").filter((tag) => attribute(tag, "width") === null || attribute(tag, "height") === null).length; return when(count, `${count} image(s) have no width and height.`, '<img src="photo.jpg" alt="…" width="800" height="600">'); } },
  { id: "https", category: "Usability", impact: "high", name: "Secure connection (HTTPS)", why: "Browsers warn visitors about sites without HTTPS, and Google prefers secure pages.", fix: ["Install an SSL certificate with your host (most offer it free).", "Redirect every HTTP address to HTTPS."], test: ({ page }) => when(!page.url.startsWith("https:"), "The page is served without HTTPS.", "# Apache (.htaccess)\nRewriteEngine On\nRewriteCond %{HTTPS} off\nRewriteRule ^(.*)$ https://%{HTTP_HOST}/$1 [R=301,L]") },
  { id: "old-tags", category: "Usability", impact: "low", name: "Modern HTML", why: "Outdated tags are ignored by newer browsers and signal an unmaintained page.", fix: ["Replace <font>, <center> and <marquee> with CSS."], test: ({ html }) => when(/<(font|center|marquee|blink)\b/i.test(html), "Outdated HTML tags are used.") },

  { id: "response", category: "Performance", impact: "high", name: "Page download time", why: "Slow pages lose visitors and rank lower. Google measures how quickly your server replies.", fix: ["Turn on page caching and use a CDN.", "Upgrade slow hosting and remove heavy plugins.", "Run a PageSpeed test for browser loading details."], test: ({ page }) => when(page.ms > 1500, `The HTML took ${(page.ms / 1000).toFixed(1)} seconds to download from our server.`) },
  { id: "weight", category: "Performance", impact: "medium", name: "HTML size", why: "A very large page takes longer to download and process, especially on slow phones.", fix: ["Remove unused code and large inline scripts or styles.", "Split very long pages."], test: ({ page }) => { const kb = Math.round(new TextEncoder().encode(page.html).length / 1024); return when(kb > 250, `The HTML is ${kb} KB.`); } },
  { id: "compression", category: "Performance", impact: "medium", name: "Compression", why: "Compression makes pages download several times faster by shrinking text files.", fix: ["Turn on Brotli or Gzip in your server, CDN or caching plugin."], test: ({ page }) => when(!/br|gzip|zstd|deflate/i.test(page.headers["content-encoding"] ?? ""), "The page was sent without compression.", "# Nginx\ngzip on;\ngzip_types text/css application/javascript application/json image/svg+xml;\n\n# Apache (.htaccess)\nAddOutputFilterByType DEFLATE text/html text/css application/javascript") },
  { id: "scripts", category: "Performance", impact: "medium", name: "Number of scripts", why: "Every script is another download and more work for the browser, which slows the page.", fix: ["Remove unused plugins and tracking scripts.", "Combine scripts and load them with defer."], test: ({ tags }) => { const count = named(tags, "script").filter((tag) => attribute(tag, "src")).length; return when(count > 20, `${count} script files.`); } },
  { id: "styles", category: "Performance", impact: "low", name: "Number of style files", why: "Each style file must load before the page can appear.", fix: ["Combine CSS files and remove styles you do not use."], test: ({ tags }) => { const count = rel(tags, "stylesheet").length; return when(count > 8, `${count} style files.`); } },
  { id: "lazy", category: "Performance", impact: "low", name: "Lazy-loaded images", why: "Loading every image at once slows the first view. Lazy loading fetches lower images only when needed.", fix: ["Add loading=\"lazy\" to images further down the page. Do not add it to the top image."], test: ({ tags }) => { const count = named(tags, "img").slice(3).filter((tag) => attribute(tag, "loading")?.toLowerCase() !== "lazy").length; return when(count > 3, `${count} lower images load immediately.`, '<img src="photo.jpg" alt="…" width="800" height="600" loading="lazy">'); } },

  { id: "og-title", category: "Social", impact: "medium", name: "Share title (Open Graph)", why: "These tags control how your page looks when shared on Facebook, WhatsApp, LinkedIn and more.", fix: ["Add Open Graph tags inside <head>.", "Most WordPress SEO plugins set them under 'Social'."], test: (c) => when(!metaContent(c.tags, "og:title"), "No og:title tag.", `<meta property="og:title" content="${esc(c.meta.title || titleFor(c))}">\n${(c.meta.description || descriptionFor(c)) ? `<meta property="og:description" content="${esc(c.meta.description || descriptionFor(c) || "")}">\n` : ""}<meta property="og:url" content="${esc(c.page.url.split(/[?#]/)[0])}">\n<meta property="og:type" content="website">\n<meta property="og:image" content="${origin(c.page.url)}/share-image.jpg"><!-- replace with your image -->`) },
  { id: "og-description", category: "Social", impact: "low", name: "Share description", why: "Without it, social sites pick random text from the page for the preview.", fix: ["Add an og:description tag."], test: (c) => when(!metaContent(c.tags, "og:description"), "No og:description tag.", (c.meta.description || descriptionFor(c)) ? `<meta property="og:description" content="${esc(c.meta.description || descriptionFor(c) || "")}">` : null) },
  { id: "og-image", category: "Social", impact: "medium", name: "Share image", why: "Shared links with a picture get far more clicks than plain links.", fix: ["Add an og:image tag with a full web address.", "Use an image about 1200 × 630 pixels."], test: ({ tags, page }) => when(!metaContent(tags, "og:image"), "No og:image tag, so shared links may have no picture.", `<meta property="og:image" content="${origin(page.url)}/share-image.jpg"><!-- replace with your image -->`) },
  { id: "x-card", category: "Social", impact: "low", name: "X (Twitter) card", why: "Tells X how to show your link: with a large picture or as a small card.", fix: ["Add a twitter:card tag."], test: ({ tags }) => when(!metaContent(tags, "twitter:card"), "No twitter:card tag.", '<meta name="twitter:card" content="summary_large_image">') },
  { id: "profiles", site: true, category: "Social", impact: "low", name: "Links to social profiles", why: "Links to your profiles help visitors and search engines connect your website with your brand.", fix: ["Link to your business profiles, for example in the footer."], test: ({ links }) => when(!links.some((link) => socialNetwork(link.href)), "No links to social profiles.", `<a href="https://www.facebook.com/yourpage">Facebook</a>\n<a href="https://www.instagram.com/yourpage">Instagram</a>\n<a href="https://www.linkedin.com/company/yourpage">LinkedIn</a>`) },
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
  return { page, html, tags, meta: pageMeta(html), links, words: text ? text.split(" ").length : 0, text };
}

const KEYWORD_STOP_WORDS = new Set("a about after all also an and are as at be been but by can do for from get has have how in into is it its more not of on or our out page pages that the their them there these this to up use using was we what when where which who will with you your".split(" "));
const keywordWords = (value: string) => (value.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).map((word) => word.replace(/['’-]+$/g, ""));

/** Evidence for the detailed free report, taken from the first HTML page fetched. */
function inspectPage(context: PageContext, site: SiteSignals) {
  const { html, tags, meta, page, text } = context;
  const headings = Array.from({ length: 6 }, (_, index) => ({ level: index + 1, values: [...html.matchAll(new RegExp(`<h${index + 1}\\b[^>]*>([\\s\\S]*?)<\\/h${index + 1}>`, "gi"))].map((match) => textOf(match[1])).filter(Boolean).slice(0, 20) }));
  const titleWords = new Set(keywordWords(meta.title));
  const descriptionWords = new Set(keywordWords(meta.description));
  const headingWords = new Set(keywordWords(headings.flatMap((item) => item.values).join(" ")));
  const counts = new Map<string, number>();
  for (const clean of keywordWords(text)) {
    if (clean.length < 3 || KEYWORD_STOP_WORDS.has(clean) || /^\d+$/.test(clean)) continue;
    counts.set(clean, (counts.get(clean) ?? 0) + 1);
  }
  const keywords = [...counts].sort((a, b) => b[1] - a[1] || compareText(a[0], b[0])).slice(0, 10).map(([keyword, frequency]) => ({
    keyword, frequency,
    inTitle: titleWords.has(keyword),
    inDescription: descriptionWords.has(keyword),
    inHeadings: headingWords.has(keyword),
  }));
  const images = named(tags, "img");
  const robotsMeta = metaContent(tags, "robots");
  return {
    url: page.url,
    title: meta.title,
    description: meta.description,
    language: attribute(named(tags, "html")[0] ?? "", "lang"),
    hreflang: named(tags, "link").filter((tag) => attribute(tag, "hreflang")).map((tag) => ({ language: attribute(tag, "hreflang") ?? "", url: attribute(tag, "href") ?? "" })).slice(0, 20),
    headings,
    keywords,
    wordCount: context.words,
    images: { total: images.length, missingAlt: images.filter((tag) => attribute(tag, "alt") === null).length },
    canonical: attribute(rel(tags, "canonical")[0] ?? "", "href"),
    noindexMeta: /\b(noindex|none)\b/i.test(robotsMeta),
    noindexHeader: /\b(noindex|none)\b/i.test(page.headers["x-robots-tag"] ?? ""),
    viewport: metaContent(tags, "viewport"),
    favicon: Boolean(rel(tags, "icon").length || rel(tags, "apple-touch-icon").length),
    imageDimensions: images.filter((tag) => attribute(tag, "width") !== null && attribute(tag, "height") !== null).length,
    secure: page.url.startsWith("https:"),
    robotsTxt: site.robotsTxt,
    sitemap: site.sitemap,
  };
}

const WEIGHT: Record<Impact, number> = { high: 3, medium: 2, low: 1 };
export function letterGrade(score: number) {
  const steps: Array<[number, string]> = [[95, "A+"], [90, "A"], [85, "A-"], [80, "B+"], [75, "B"], [70, "B-"], [65, "C+"], [60, "C"], [55, "C-"], [50, "D+"], [40, "D"]];
  return steps.find(([least]) => score >= least)?.[1] ?? "F";
}

type Outcome = { id: string; category: Category; impact: Impact; name: string; why: string; fix: string[]; passed: number; checked: number; failures: Array<{ url: string; problem: string; suggestion?: string }> };

function score(outcomes: Outcome[]) {
  const total = outcomes.reduce((sum, item) => sum + WEIGHT[item.impact], 0);
  return total ? Math.round((outcomes.reduce((sum, item) => sum + WEIGHT[item.impact] * (item.passed / item.checked), 0) / total) * 100) : 0;
}

export function gradeWebsite(pages: CrawledPage[], site: SiteSignals) {
  if (!pages.length) throw new Error("No pages to grade.");
  const contexts = pages.map(read);
  const outcomes: Outcome[] = RULES.map(({ id, category, impact, name, why, fix, test, site: wholeSite }) => {
    const results = contexts.map((context) => ({ url: context.page.url, ...test(context) }));
    if (wholeSite) {
      // One page with the item is enough, because footers and headers are shared by the whole website.
      const missing = results.every((result) => result.problem);
      return { id, category, impact, name, why, fix, checked: 1, passed: missing ? 0 : 1, failures: missing ? [{ url: new URL(contexts[0].page.url).origin, problem: `${results[0].problem} (checked ${contexts.length} ${contexts.length === 1 ? "page" : "pages"})`, ...(results[0].suggestion ? { suggestion: results[0].suggestion } : {}) }] : [] };
    }
    const failures = results.flatMap(({ url, problem, suggestion }) => (problem ? [{ url, problem, ...(suggestion ? { suggestion } : {}) }] : []));
    return { id, category, impact, name, why, fix, checked: contexts.length, passed: contexts.length - failures.length, failures };
  });
  const wholeSiteIds = new Set(RULES.filter((rule) => rule.site).map((rule) => rule.id));
  // Checks about the whole website are counted once, and left out when they could not be read.
  const origin = new URL(pages[0].url).origin;
  const brand = brandOf(pages[0].url);
  const topLinks = [...new Set(contexts[0].links.filter((link) => link.href.origin === origin && link.label && link.href.pathname.length > 1).map((link) => `- [${link.label.slice(0, 60)}](${link.href.origin}${link.href.pathname})`))].slice(0, 6);
  const siteCheck = (id: string, category: Category, name: string, why: string, found: boolean | null, problem: string, fix: string[], suggestion?: string, impact: Impact = "medium") => {
    if (found !== null) outcomes.push({ id, category, impact, name, why, fix, checked: 1, passed: found ? 1 : 0, failures: found ? [] : [{ url: origin, problem, ...(suggestion ? { suggestion } : {}) }] });
  };
  siteCheck("robots", "On-page SEO", "robots.txt", "robots.txt tells search engines which parts of your site they may visit and where your sitemap is.", site.robotsTxt, "No robots.txt file.", ["Publish /robots.txt at the top level of your website.", "On WordPress, an SEO plugin can create it under its Tools or Settings."], `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml`);
  siteCheck("sitemap", "On-page SEO", "XML sitemap", "A sitemap lists your pages so Google finds new and updated ones faster.", site.sitemap, "No XML sitemap found.", ["Publish /sitemap.xml. WordPress SEO plugins and most site builders create it for you.", "Submit it in Google Search Console under Sitemaps."], `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${origin}/</loc></url>\n</urlset>`);
  siteCheck("llms", "GEO", "llms.txt for AI assistants", "llms.txt is a short guide that points AI assistants to your most useful pages. It is optional but increasingly read.", site.llmsTxt, "No /llms.txt file.", ["Create /llms.txt with a short description and links to your key pages.", "Keep it plain Markdown."], `# ${brand}\n\n> ${(contexts[0].meta.description || "One sentence about what you offer.").slice(0, 160)}\n\n## Key pages\n${topLinks.join("\n") || `- [Home](${origin}/)`}`, "low");
  siteCheck("ai-bots", "GEO", "AI crawlers are allowed", "If robots.txt blocks AI crawlers, assistants such as ChatGPT, Claude and Perplexity cannot read your site to answer questions about you.", site.aiBlocked === null ? null : site.aiBlocked.length === 0, `Blocked: ${(site.aiBlocked ?? []).join(", ")}.`, ["Remove the Disallow rules for these crawlers if you want to appear in AI answers.", "Keep them blocked only if you do not want your content used."], (site.aiBlocked ?? []).map((agent) => `User-agent: ${agent}\nAllow: /`).join("\n\n"), "medium");
  const duplicates = new Map<string, string[]>();
  for (const context of contexts) if (context.meta.title) duplicates.set(context.meta.title, [...(duplicates.get(context.meta.title) ?? []), context.page.url]);
  if (contexts.length > 1) {
    const failures = [...duplicates].flatMap(([title, urls]) => (urls.length > 1 ? urls.map((url) => ({ url, problem: `Shares the title “${title.slice(0, 80)}” with ${urls.length - 1} other page(s).` })) : []));
    outcomes.push({ id: "duplicate-title", category: "On-page SEO", impact: "medium", name: "Unique titles", why: "When pages share a title, Google cannot tell which one to show for a search.", fix: ["Give every page its own title that describes only that page."], checked: contexts.length, passed: contexts.length - failures.length, failures });
  }

  const categories = CATEGORIES.map((name) => { const value = score(outcomes.filter((item) => item.category === name)); return { name, score: value, grade: letterGrade(value) }; });
  const overall = Math.round(categories.reduce((sum, item) => sum + item.score, 0) / categories.length);
  const issues = outcomes.filter((item) => item.failures.length)
    .sort((a, b) => WEIGHT[b.impact] - WEIGHT[a.impact] || b.failures.length - a.failures.length)
    .map(({ id, category, impact, name, why, fix, failures, checked }) => ({ id, category, impact, name, why, fix, failures, checked }));
  const pageResults = contexts.map((context) => {
    const found = outcomes.flatMap((item) => item.failures.filter((failure) => failure.url === context.page.url && !["robots", "sitemap", "llms", "ai-bots"].includes(item.id) && !wholeSiteIds.has(item.id)).map((failure) => ({ id: item.id, name: item.name, impact: item.impact, problem: failure.problem, suggestion: failure.suggestion })));
    const value = score(RULES.map((rule) => ({ ...rule, checked: 1, passed: found.some((item) => item.id === rule.id) ? 0 : 1, failures: [] })));
    return { url: context.page.url, status: context.page.status, title: context.meta.title, description: context.meta.description, words: context.words, links: context.links.length, milliseconds: context.page.ms, score: value, grade: letterGrade(value), issues: found };
  });
  // Social profiles linked anywhere on the pages checked, with the pages that link to each.
  const found = new Map<string, Map<string, Set<string>>>();
  for (const context of contexts) for (const link of context.links) {
    const network = socialNetwork(link.href);
    if (!network) continue;
    const urls = found.get(network) ?? new Map<string, Set<string>>();
    urls.set(link.href.href, (urls.get(link.href.href) ?? new Set()).add(context.page.url));
    found.set(network, urls);
  }
  const first = contexts[0];
  const shareTags = [["Open Graph title", "og:title"], ["Open Graph description", "og:description"], ["Open Graph image", "og:image"], ["X card", "twitter:card"]].map(([name, key]) => ({ name, found: Boolean(metaContent(first.tags, key)) }));
  const social = {
    count: [...found.values()].reduce((sum, urls) => sum + urls.size, 0),
    networks: NETWORKS.map(({ name }) => ({ name, profiles: [...(found.get(name) ?? [])].map(([url, on]) => ({ url, pages: on.size })) })),
    shareTags,
    // Links to share on social sites do not count as profiles, but are worth showing.
    sameAs: Boolean(first.html.match(/"sameAs"\s*:/)),
  };
  return { score: overall, grade: letterGrade(overall), categories, social, issues, passed: outcomes.filter((item) => !item.failures.length).map(({ id, category, name }) => ({ id, category, name })), pages: pageResults, inspection: inspectPage(first, site) };
}
export type GradeReport = ReturnType<typeof gradeWebsite>;
