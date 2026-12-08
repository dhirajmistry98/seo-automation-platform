import type { SeoIssue } from "../audit.ts";
import { issue, plural, tagAttr, withCount } from "./issue.ts";

/** What the per-page checks need. Everything here is read from the page's own HTML and response headers. */
export type PageCheckInput = {
  html: string;
  finalUrl: string;
  headers: Headers;
  title: string;
  h1s: string[];
  canonical: string;
  structuredDataCount: number;
  externalLinkCount: number;
};

export const EXTERNAL_LINK_LIMIT = 100;
export const RESOURCE_LIMIT = 100;
export const HTML_SIZE_LIMIT = 1_000_000;
export const H1_LENGTH_LIMIT = 70;

/**
 * Extra checks on one page, run after the core checks in audit.ts.
 * Each rule reports what was found in the page itself, never a guess about rankings or traffic.
 */
export function pageChecks(input: PageCheckInput): SeoIssue[] {
  const { html, finalUrl, headers, title } = input;
  const found: SeoIssue[] = [];
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head\s*>/i)?.[1] ?? "";
  const metaTags = [...head.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag);
  const page = new URL(finalUrl);

  // Document and head
  if (!/^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype\s+html/i.test(html)) found.push(issue("technical.doctype_missing", "Missing doctype", "warning", "The page does not start with <!DOCTYPE html>, so browsers may render it in quirks mode.", "Add <!DOCTYPE html> as the first line of the page.", "No HTML5 doctype at the start of the document"));
  // Only titles in the head count: SVG icons in the body carry their own <title>.
  const titleCount = [...head.replace(/<svg\b[\s\S]*?<\/svg\s*>/gi, "").matchAll(/<title\b[^>]*>/gi)].length;
  if (titleCount > 1) found.push(issue("metadata.title_multiple", "More than one title tag", "warning", "Search engines pick only one title, and may not pick the one you want.", "Keep a single <title> in the page head.", `${titleCount} title tags`));
  const descriptions = metaTags.filter((tag) => /\bname\s*=\s*["']?description\b/i.test(tag));
  if (descriptions.length > 1) found.push(issue("metadata.description_multiple", "More than one meta description", "warning", "Search engines may ignore or mix up repeated descriptions.", "Keep a single meta description in the page head.", `${descriptions.length} meta descriptions`));
  const refresh = metaTags.find((tag) => /\bhttp-equiv\s*=\s*["']?refresh\b/i.test(tag));
  if (refresh) found.push(issue("technical.meta_refresh", "Page uses a meta refresh", "warning", "A meta refresh sends visitors elsewhere without a proper redirect, which search engines handle poorly.", "Replace it with a 301 redirect on the server.", (tagAttr(refresh, "content") ?? "").slice(0, 160)));
  const icons = [...head.matchAll(/<link\b[^>]*>/gi)].filter(([tag]) => /\bicon\b/i.test(tagAttr(tag, "rel") ?? ""));
  if (!icons.length) found.push(issue("metadata.favicon_missing", "No favicon link", "notice", "No icon is declared in the page head. Google shows the site icon next to results.", "Add <link rel=\"icon\" href=\"/favicon.ico\"> or a PNG/SVG icon.", "No <link rel=\"icon\"> found"));

  // Headings
  const h1 = input.h1s[0]?.trim() ?? "";
  if (h1 && title && h1.toLowerCase() === title.trim().toLowerCase()) found.push(issue("metadata.title_h1_same", "Title and H1 are identical", "notice", "The title and main heading say exactly the same thing, which misses a chance to cover related wording.", "Keep both on topic but word them differently.", h1.slice(0, 120)));
  const longH1 = input.h1s.find((text) => text.length > H1_LENGTH_LIMIT);
  if (longH1) found.push(issue("headings.h1_long", "H1 is very long", "notice", `The main heading is over ${H1_LENGTH_LIMIT} characters.`, "Use a short, clear H1 and put the detail in the text below it.", `${longH1.length} characters`));

  // Content
  const text = html.replace(/<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<[^>]+>/gi, " ");
  if (/lorem ipsum/i.test(text)) found.push(issue("content.placeholder_text", "Placeholder text on the page", "warning", "The page still contains \"lorem ipsum\" filler text.", "Replace the filler with real content.", "\"lorem ipsum\" found"));
  const deprecated = [...new Set([...html.matchAll(/<(font|center|marquee|blink|frameset|applet)\b/gi)].map((match) => match[1].toLowerCase()))];
  if (deprecated.length) found.push(issue("technical.deprecated_html", "Outdated HTML tags", "notice", "These tags are no longer part of HTML and may display differently across browsers.", "Replace them with CSS and current HTML elements.", deprecated.map((tag) => `<${tag}>`).join(", ")));
  if (!input.structuredDataCount && !/\bitemtype\s*=/i.test(html)) found.push(issue("schema.missing", "No structured data", "notice", "The page has no JSON-LD or microdata, so it cannot qualify for rich results.", "Add JSON-LD that matches the page, such as Organization, Product, Article or BreadcrumbList.", "No structured data found"));

  // Images
  const imageTags = [...html.matchAll(/<img\b[^>]*>/gi)].map(([tag]) => tag).filter((tag) => tagAttr(tag, "src"));
  const unsized = imageTags.filter((tag) => !tagAttr(tag, "width") || !tagAttr(tag, "height"));
  if (unsized.length) found.push(withCount(unsized.length, "images.dimensions_missing", "Images without width and height", "notice", "Images without set dimensions make the layout jump while the page loads (layout shift).", "Add width and height attributes to each image.", `${unsized.length} of ${plural(imageTags.length, "image")}`));

  // Links
  const anchors = [...html.matchAll(/<a\b[^>]*>/gi)].map(([tag]) => tagAttr(tag, "href") ?? "");
  const scriptLinks = anchors.filter((href) => /^\s*javascript:/i.test(href));
  if (scriptLinks.length) found.push(withCount(scriptLinks.length, "internal.javascript_link", "Links that use javascript:", "notice", "Search engines cannot follow javascript: links.", "Use a real URL in href, and keep any script on the click handler.", plural(scriptLinks.length, "link")));
  if (page.protocol === "https:") {
    const insecure = [...new Set(anchors.flatMap((href) => { try { const target = new URL(href, finalUrl); return target.protocol === "http:" && target.hostname === page.hostname ? [target.href] : []; } catch { return []; } }))];
    if (insecure.length) found.push(withCount(insecure.length, "internal.http_link", "Links to the HTTP version of this site", "notice", "Links from this HTTPS page lead to insecure HTTP addresses on your own site, which adds a redirect.", "Change the links to https://.", `${plural(insecure.length, "link")}: ${insecure.slice(0, 5).join(", ")}`));
  }
  if (input.externalLinkCount > EXTERNAL_LINK_LIMIT) found.push(issue("external.too_many_links", "Very many external links", "notice", `The page links to more than ${EXTERNAL_LINK_LIMIT} other websites.`, "Keep external links to sources that help the reader.", plural(input.externalLinkCount, "external link")));

  // Canonical
  if (input.canonical) {
    try {
      const target = new URL(input.canonical, finalUrl);
      const same = (value: URL) => `${value.origin}${value.pathname.replace(/\/+$/, "")}${value.search}`;
      if (target.origin === page.origin && same(target) !== same(page)) found.push(issue("technical.canonicalised", "Page points its canonical to another page", "notice", "This page tells search engines that another URL is the main version, so this one is unlikely to be shown in results.", "Confirm this is intended. If this page should rank, point the canonical to itself.", target.href));
    } catch { /* an invalid canonical is reported by the core checks */ }
  }

  // Speed and transport
  const bytes = new TextEncoder().encode(html).byteLength;
  if (bytes > HTML_SIZE_LIMIT) found.push(issue("technical.html_large", "Large HTML page", "warning", "The HTML alone is over 1 MB, which slows the first load, especially on mobile.", "Remove inline data, unused markup and large inline scripts or styles.", `${Math.round(bytes / 1024)} KB`));
  const scripts = [...head.matchAll(/<script\b[^>]*>/gi)].map(([tag]) => tag);
  const blocking = scripts.filter((tag) => tagAttr(tag, "src") && tagAttr(tag, "async") === null && tagAttr(tag, "defer") === null && !/module/i.test(tagAttr(tag, "type") ?? ""));
  if (blocking.length >= 3) found.push(issue("technical.render_blocking", "Scripts block the page from showing", "notice", "Scripts in the head without async or defer stop the browser from drawing the page until they load.", "Add defer (or async) to scripts that are not needed to draw the first screen.", `${plural(blocking.length, "blocking script")}`));
  const resources = [...html.matchAll(/<script\b[^>]*\bsrc\s*=|<link\b[^>]*\brel\s*=\s*["']?stylesheet/gi)].length;
  if (resources > RESOURCE_LIMIT) found.push(issue("technical.too_many_resources", "Too many script and style files", "notice", `The page loads more than ${RESOURCE_LIMIT} JavaScript and CSS files.`, "Combine files and remove plugins or scripts you do not use.", plural(resources, "file")));
  if (bytes > 10_000 && !headers.get("content-encoding")) found.push(issue("technical.compression_missing", "Page is not compressed", "notice", "The server sent the HTML without gzip or Brotli compression, so it takes longer to download.", "Turn on gzip or Brotli compression on the server or CDN.", "No Content-Encoding header"));
  if (page.protocol === "https:" && !headers.get("strict-transport-security")) found.push(issue("technical.hsts_missing", "No HSTS header", "notice", "Browsers are not told to always use HTTPS for this site.", "Send a Strict-Transport-Security header once HTTPS works everywhere.", "No Strict-Transport-Security header"));
  return found;
}
