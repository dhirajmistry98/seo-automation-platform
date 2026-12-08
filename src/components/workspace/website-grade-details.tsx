import type { ReactNode } from "react";
import type { SiteGrade } from "@/lib/seo/grade-server";

type Inspection = SiteGrade["inspection"];

function Finding({ title, detail, state, children }: { title: string; detail: string; state: "pass" | "warn" | "info"; children?: ReactNode }) {
  return <div className="wg-finding">
    <div className="wg-finding-head"><div><h4>{title}</h4><p>{detail}</p></div><span className="wg-finding-state" data-state={state} aria-label={state === "pass" ? "Passed" : state === "warn" ? "Needs attention" : "Information"}>{state === "pass" ? "✓" : state === "warn" ? "×" : "i"}</span></div>
    {children && <div className="wg-finding-evidence">{children}</div>}
  </div>;
}

const availability = (value: boolean | null) => value === null ? "Could not verify" : value ? "Found" : "Not found";

export function OnPageResults({ report, children }: { report: SiteGrade; children?: ReactNode }) {
  const item = report.categories.find((category) => category.name === "On-page SEO");
  const page = report.inspection;
  const titleGood = page.title.length >= 10 && page.title.length <= 60;
  const descriptionGood = page.description.length >= 50 && page.description.length <= 160;
  const h1 = page.headings[0].values;
  const h2to6 = page.headings.slice(1);
  return <section id="wg-On-page SEO" className="wg-detail-section">
    <header className="wg-detail-heading"><div><h3>On-Page SEO Results</h3><p>Checks from the downloaded HTML of <a href={page.url} target="_blank" rel="noreferrer">{page.url}</a>.</p></div><span className="wg-section-grade">{item?.grade ?? "—"}</span></header>
    <Finding title="Title Tag" detail={page.title ? titleGood ? "Your page has a title of useful length." : "The title length could be improved." : "Your page has no title tag."} state={titleGood ? "pass" : "warn"}><p>{page.title || "No title found"}</p><small>Length: {page.title.length} characters · Suggested range: 10–60</small></Finding>
    <Finding title="Meta Description Tag" detail={page.description ? descriptionGood ? "Your page has a description of useful length." : "The description length could be improved." : "Your page has no meta description."} state={descriptionGood ? "pass" : "warn"}><p>{page.description || "No description found"}</p><small>Length: {page.description.length} characters · Suggested range: 50–160</small></Finding>
    <Finding title="SERP Snippet Preview" detail="An illustration of how this page might appear in search. Search engines may rewrite it." state="info"><div className="wg-serp"><span>{new URL(page.url).hostname} · {page.url}</span><strong>{page.title || new URL(page.url).hostname}</strong><p>{page.description || "Search engines may choose text from the page when a description is missing."}</p></div></Finding>
    <Finding title="Hreflang Usage" detail={page.hreflang.length ? `${page.hreflang.length} language alternate${page.hreflang.length === 1 ? "" : "s"} declared.` : "No hreflang alternates were found. This is fine for a single-language site."} state="info">{page.hreflang.length > 0 && <ul>{page.hreflang.map((entry, index) => <li key={`${entry.language}-${index}`}>{entry.language}: {entry.url}</li>)}</ul>}</Finding>
    <Finding title="Language" detail={page.language ? `Declared language: ${page.language}` : "No language was declared on the HTML tag."} state={page.language ? "pass" : "warn"} />
    <Finding title="H1 Header Tag Usage" detail={h1.length === 1 ? "Your page has one H1 heading." : `Your page has ${h1.length} H1 headings; one clear main heading is recommended.`} state={h1.length === 1 ? "pass" : "warn"}>{h1.length > 0 && <ul>{h1.map((value, index) => <li key={index}>{value}</li>)}</ul>}</Finding>
    <Finding title="H2–H6 Header Tag Usage" detail={h2to6.some((row) => row.values.length) ? "Your page uses subheadings to organise content." : "No subheadings were found."} state={h2to6.some((row) => row.values.length) ? "pass" : "warn"}><div className="wg-heading-counts">{h2to6.map((row) => <span key={row.level}>H{row.level} <b>{row.values.length}</b></span>)}</div></Finding>
    <Finding title="Amount of Content" detail={`${page.wordCount.toLocaleString()} visible words found in the downloaded HTML.`} state={page.wordCount >= 300 ? "pass" : "warn"} />
    <Finding title="Image Alt Attributes" detail={`${page.images.total - page.images.missingAlt} of ${page.images.total} images have an alt attribute.`} state={page.images.missingAlt ? "warn" : "pass"} />
    <Finding title="Canonical Tag" detail={page.canonical ? "A canonical URL is declared." : "No canonical tag was found."} state={page.canonical ? "pass" : "warn"}>{page.canonical && <p>{page.canonical}</p>}</Finding>
    <Finding title="Indexability" detail={page.noindexMeta || page.noindexHeader ? "A noindex directive was found." : "No noindex directive was found in the page or response headers."} state={page.noindexMeta || page.noindexHeader ? "warn" : "pass"} />
    <Finding title="Robots.txt" detail={availability(page.robotsTxt)} state={page.robotsTxt === null ? "info" : page.robotsTxt ? "pass" : "warn"} />
    <Finding title="XML Sitemap" detail={availability(page.sitemap)} state={page.sitemap === null ? "info" : page.sitemap ? "pass" : "warn"} />
    {children}
  </section>;
}

export function KeywordConsistency({ page }: { page: Inspection }) {
  return <section id="wg-Keyword Consistency" className="wg-detail-section">
    <header className="wg-detail-heading"><div><h3>Keyword Consistency</h3><p>The most frequent individual words in visible HTML text, and whether each appears in key page tags. This does not measure search volume or rankings.</p></div></header>
    {page.keywords.length ? <div className="wg-table-scroll"><table className="wg-keywords"><thead><tr><th scope="col">Keyword</th><th scope="col">Title</th><th scope="col">Description</th><th scope="col">Headings</th><th scope="col">Page frequency</th></tr></thead><tbody>{page.keywords.map((item) => <tr key={item.keyword}><th scope="row">{item.keyword}</th><td>{item.inTitle ? "✓" : "—"}</td><td>{item.inDescription ? "✓" : "—"}</td><td>{item.inHeadings ? "✓" : "—"}</td><td>{item.frequency}</td></tr>)}</tbody></table></div> : <p className="wg-note">There was not enough visible text to identify keywords.</p>}
  </section>;
}

export function BacklinkSummary() {
  return <section id="wg-Backlink Summary" className="wg-detail-section">
    <header className="wg-detail-heading"><div><h3>Backlink Summary</h3><p>Backlinks are links from other websites to this site.</p></div></header>
    <div className="wg-backlink-empty"><div className="wg-backlink-stats"><span><b>—</b>Backlinks</span><span><b>—</b>Referring domains</span></div><p>This free HTML audit cannot discover incoming links across the web. No backlink totals are included in the grade. To see a measured backlink summary, <a href="/dashboard/backlinks">open the backlink checker</a> and import a provider export.</p></div>
  </section>;
}

export function UsabilityResults({ report, children }: { report: SiteGrade; children?: ReactNode }) {
  const page = report.inspection;
  const item = report.categories.find((category) => category.name === "Usability");
  const zoomBlocked = /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?(?![\d.])/i.test(page.viewport);
  return <section id="wg-Usability" className="wg-detail-section">
    <header className="wg-detail-heading"><div><h3>Usability</h3><p>Mobile and accessibility signals found in the page HTML.</p></div><span className="wg-section-grade">{item?.grade ?? "—"}</span></header>
    <Finding title="Mobile Viewport" detail={page.viewport ? "A mobile viewport is declared." : "No mobile viewport was found."} state={page.viewport ? "pass" : "warn"}>{page.viewport && <p>{page.viewport}</p>}</Finding>
    <Finding title="Visitors Can Zoom" detail={zoomBlocked ? "The viewport limits zooming." : "No zoom restriction was found."} state={zoomBlocked ? "warn" : "pass"} />
    <Finding title="HTTPS" detail={page.secure ? "This page was fetched over HTTPS." : "This page was fetched over HTTP."} state={page.secure ? "pass" : "warn"} />
    <Finding title="Website Icon" detail={page.favicon ? "An icon is declared." : "No favicon or Apple touch icon was found."} state={page.favicon ? "pass" : "warn"} />
    <Finding title="Image Dimensions" detail={`${page.imageDimensions} of ${page.images.total} images have width and height attributes.`} state={page.imageDimensions === page.images.total ? "pass" : "warn"} />
    {children}
  </section>;
}
