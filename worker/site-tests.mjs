// Browser tests against one public page, using Playwright. Every request the page makes is checked against the same
// public-address rules as the crawler, so a page cannot be used to reach private networks.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { resolvePublicUrl } from "../src/lib/seo/url-security.ts";

const require = createRequire(import.meta.url);
const AXE = () => require("axe-core").source;
export const VIEWPORTS = [{ name: "mobile", width: 375, height: 812 }, { name: "tablet", width: 768, height: 1024 }, { name: "desktop", width: 1280, height: 800 }];
const allowPrivate = () => process.env.SITE_TEST_ALLOW_PRIVATE === "1"; // tests only

async function allowedUrl(url, cache) {
  if (allowPrivate()) return true;
  const key = new URL(url).host;
  if (!cache.has(key)) cache.set(key, resolvePublicUrl(url).then(() => true, () => false));
  return cache.get(key);
}

async function openPage(browser, url, viewport, cache, events) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, userAgent: "SEOStudioSiteTest/1.0", javaScriptEnabled: true });
  await context.route("**/*", async (route) => { const u = route.request().url(); if (/^https?:/.test(u) && !(await allowedUrl(u, cache))) return route.abort("blockedbyclient"); return route.continue(); });
  const page = await context.newPage();
  page.on("console", (m) => { if (m.type() === "error") events.console.push(m.text().slice(0, 300)); });
  page.on("pageerror", (e) => events.pageErrors.push(String(e.message).slice(0, 300)));
  page.on("requestfailed", (r) => { if (r.failure()?.errorText !== "net::ERR_BLOCKED_BY_CLIENT") events.failed.push(`${r.url().slice(0, 200)} (${r.failure()?.errorText})`); });
  page.on("response", (r) => { if (r.status() >= 400) events.badResponses.push(`${r.status()} ${r.url().slice(0, 200)}`); });
  const response = await page.goto(url, { waitUntil: "load", timeout: 30_000 });
  return { context, page, response };
}

const suiteResult = (findings, metrics = {}) => ({ passed: findings.every((f) => f.severity === "info"), findings, metrics });
const f = (severity, message, detail) => ({ severity, message, ...(detail !== undefined ? { detail } : {}) });

async function seo(page, response) {
  const d = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => { try { JSON.parse(s.textContent); return true; } catch { return false; } });
    return { title: document.title, description: q('meta[name="description"]')?.content ?? null, canonical: q('link[rel="canonical"]')?.href ?? null, robots: q('meta[name="robots"]')?.content ?? null, lang: document.documentElement.lang, viewport: q('meta[name="viewport"]')?.content ?? null, h1: [...document.querySelectorAll("h1")].map((h) => h.textContent.trim()), ogTitle: q('meta[property="og:title"]')?.content ?? null, imagesNoAlt: [...document.images].filter((i) => !i.hasAttribute("alt")).length, jsonLd: ld };
  });
  const out = [];
  const status = response?.status() ?? 0;
  if (status >= 400 || status === 0) out.push(f("error", `Page responded with HTTP ${status}.`));
  if (!d.title.trim()) out.push(f("error", "The page has no <title>.")); else if (d.title.length > 60) out.push(f("warning", `Title is ${d.title.length} characters (about 60 or fewer is recommended).`));
  if (!d.description) out.push(f("error", "The page has no meta description.")); else if (d.description.length > 160) out.push(f("warning", `Meta description is ${d.description.length} characters.`));
  if (!d.canonical) out.push(f("warning", "No canonical link.")); 
  if (d.h1.length !== 1) out.push(f(d.h1.length ? "warning" : "error", `Expected exactly one H1, found ${d.h1.length}.`));
  if (d.robots && /noindex/i.test(d.robots)) out.push(f("warning", "The page is set to noindex.", d.robots));
  if (!d.lang) out.push(f("warning", "The <html> element has no lang attribute."));
  if (!d.viewport) out.push(f("warning", "No viewport meta tag."));
  if (d.imagesNoAlt) out.push(f("warning", `${d.imagesNoAlt} image(s) have no alt attribute.`));
  if (d.jsonLd.some((ok) => !ok)) out.push(f("error", "A JSON-LD block is not valid JSON."));
  return { ...suiteResult(out, { status, titleLength: d.title.length, h1Count: d.h1.length, jsonLdBlocks: d.jsonLd.length }), facts: { status, title: d.title, description: d.description, canonical: d.canonical, h1: d.h1[0] ?? null } };
}

async function responsive(browser, url, cache) {
  const out = [], shots = [];
  for (const vp of VIEWPORTS) {
    const events = { console: [], pageErrors: [], failed: [], badResponses: [] };
    const { context, page } = await openPage(browser, url, vp, cache, events);
    const r = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, wide: [...document.querySelectorAll("body *")].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 5).map((el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "")) }));
    if (r.scrollWidth > r.innerWidth + 1) out.push(f("error", `Horizontal scrolling at ${vp.name} (${vp.width}px): page is ${r.scrollWidth}px wide.`, r.wide));
    shots.push({ name: `responsive-${vp.name}.png`, contentType: "image/png", base64: (await page.screenshot({ type: "png" })).toString("base64") });
    await context.close();
  }
  return { ...suiteResult(out, { viewports: VIEWPORTS.map((v) => v.width) }), files: shots };
}

async function links(page, url, cache) {
  const hrefs = await page.evaluate(() => [...new Set([...document.querySelectorAll("a[href]")].map((a) => a.href).filter((h) => /^https?:/.test(h)))].slice(0, 60));
  const out = [];
  let checked = 0;
  for (const href of hrefs) {
    if (!(await allowedUrl(href, cache))) { out.push(f("info", "Skipped a link to a non-public address.", href)); continue; }
    checked += 1;
    try {
      let res = await fetch(href, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(10_000) });
      if (res.status === 405 || res.status === 403) res = await fetch(href, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(10_000) });
      if (res.status >= 400) out.push(f("error", `Broken link (HTTP ${res.status}).`, href));
    } catch { out.push(f("error", "Link could not be reached.", href)); }
  }
  return suiteResult(out, { linksFound: hrefs.length, linksChecked: checked });
}

async function accessibility(page) {
  await page.addScriptTag({ content: AXE() });
  const res = await page.evaluate(async () => { const r = await window.axe.run(document, { resultTypes: ["violations"] }); return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, example: v.nodes[0]?.html?.slice(0, 160) })); });
  const out = res.map((v) => f(v.impact === "critical" || v.impact === "serious" ? "error" : "warning", `${v.help} (${v.id}, ${v.nodes} element${v.nodes === 1 ? "" : "s"}).`, v.example));
  return suiteResult(out, { violations: res.length, critical: res.filter((v) => v.impact === "critical").length, serious: res.filter((v) => v.impact === "serious").length });
}

function javascript(events) {
  const out = [...events.pageErrors.map((m) => f("error", "Uncaught JavaScript error.", m)), ...events.console.map((m) => f("warning", "Console error.", m)), ...events.failed.map((m) => f("warning", "A request failed.", m)), ...events.badResponses.map((m) => f("warning", "A request returned an error status.", m))];
  return suiteResult(out, { pageErrors: events.pageErrors.length, consoleErrors: events.console.length, failedRequests: events.failed.length + events.badResponses.length });
}

async function performance(page) {
  const m = await page.evaluate(() => new Promise((resolve) => {
    const nav = performance.getEntriesByType("navigation")[0];
    let lcp = 0, cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    setTimeout(() => resolve({ ttfb: Math.round(nav.responseStart), dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), lcp: Math.round(lcp), cls: Math.round(cls * 1000) / 1000, requests: performance.getEntriesByType("resource").length, transferBytes: Math.round(performance.getEntriesByType("resource").reduce((s, r) => s + (r.transferSize || 0), nav.transferSize || 0)) }), 800);
  }));
  const out = [];
  if (m.lcp > 4000) out.push(f("error", `Largest Contentful Paint is ${m.lcp} ms (4000 ms or less is the "poor" boundary).`)); else if (m.lcp > 2500) out.push(f("warning", `Largest Contentful Paint is ${m.lcp} ms (2500 ms or less is "good").`));
  if (m.cls > 0.25) out.push(f("error", `Cumulative Layout Shift is ${m.cls}.`)); else if (m.cls > 0.1) out.push(f("warning", `Cumulative Layout Shift is ${m.cls}.`));
  if (m.ttfb > 800) out.push(f("warning", `Time to first byte is ${m.ttfb} ms.`));
  return suiteResult(out, { ...m, note: "Lab measurement from one load in a headless browser; not field data." });
}

function regression(snapshot, baseline) {
  if (!baseline) return suiteResult([f("info", "No previous result for this URL: this run is the baseline.")], { baseline: false });
  const out = [];
  for (const key of ["status", "title", "description", "canonical", "h1"]) if (snapshot[key] !== baseline[key]) out.push(f("warning", `${key} changed.`, { before: baseline[key], after: snapshot[key] }));
  for (const key of ["a11yViolations", "pageErrors", "brokenLinks", "seoErrors"]) if (typeof baseline[key] === "number" && typeof snapshot[key] === "number" && snapshot[key] > baseline[key]) out.push(f("error", `${key} increased from ${baseline[key]} to ${snapshot[key]}.`));
  if (typeof baseline.lcp === "number" && typeof snapshot.lcp === "number" && snapshot.lcp > baseline.lcp * 1.25 && snapshot.lcp - baseline.lcp > 300) out.push(f("warning", `LCP got slower: ${baseline.lcp} ms to ${snapshot.lcp} ms.`));
  return suiteResult(out, { baseline: true });
}

export async function runSiteTests(payload) {
  const { url, suites = [], baseline = null } = payload;
  if (!allowPrivate()) await resolvePublicUrl(url);
  const cache = new Map();
  const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const files = [];
  try {
    const events = { console: [], pageErrors: [], failed: [], badResponses: [] };
    const { context, page, response } = await openPage(browser, url, VIEWPORTS[2], cache, events);
    const results = {};
    const facts = (await seo(page, response));
    if (suites.includes("seo") || suites.includes("regression")) results.seo = { passed: facts.passed, findings: facts.findings, metrics: facts.metrics };
    if (suites.includes("javascript") || suites.includes("regression")) results.javascript = javascript(events);
    if (suites.includes("accessibility") || suites.includes("regression")) results.accessibility = await accessibility(page);
    if (suites.includes("performance") || suites.includes("regression")) results.performance = await performance(page);
    if (suites.includes("links") || suites.includes("regression")) results.links = await links(page, url, cache);
    await context.close();
    if (suites.includes("responsive")) { const r = await responsive(browser, url, cache); results.responsive = { passed: r.passed, findings: r.findings, metrics: r.metrics }; files.push(...r.files); }
    const snapshot = { status: facts.facts.status, title: facts.facts.title, description: facts.facts.description, canonical: facts.facts.canonical, h1: facts.facts.h1, a11yViolations: results.accessibility?.metrics.violations, pageErrors: results.javascript?.metrics.pageErrors, brokenLinks: results.links?.findings.filter((x) => x.message.startsWith("Broken") || x.message.startsWith("Link could not")).length, seoErrors: results.seo?.findings.filter((x) => x.severity === "error").length, lcp: results.performance?.metrics.lcp, takenAt: new Date().toISOString() };
    if (suites.includes("regression")) results.regression = regression(snapshot, baseline);
    for (const key of Object.keys(results)) if (!suites.includes(key)) delete results[key];
    const summary = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, { passed: v.passed, errors: v.findings.filter((x) => x.severity === "error").length, warnings: v.findings.filter((x) => x.severity === "warning").length }]));
    const result = { url, finalUrl: page.url(), testedAt: new Date().toISOString(), browser: "chromium (headless)", passed: Object.values(results).every((r) => r.passed), summary, suites: results, snapshot, fingerprint: createHash("sha256").update(JSON.stringify(snapshot)).digest("hex").slice(0, 16) };
    files.push({ name: "report.json", contentType: "application/json", base64: Buffer.from(JSON.stringify(result, null, 2)).toString("base64") });
    return { ok: true, result, files };
  } finally { await browser.close(); }
}
