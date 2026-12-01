/**
 * Domain overview and security checklist. Pure functions over public facts about a domain.
 * A fact that could not be read is `null` and its check is "unknown": it is never counted as a failure.
 */
import { sameSite, securityHeaders, testRobots } from "./toolbox";

export type DomainFacts = {
  domain: string;
  /** The registry record, from RDAP. Null when the registry did not answer. */
  registration: { name: string; registrar: string | null; created: string | null; expires: string | null; statuses: string[]; dnssec: boolean | null } | null;
  dns: { addresses: string[] | null; ipv6: string[] | null; nameServers: string[] | null; mail: string[] | null; txt: string[] | null; dmarc: string[] | null; caa: string[] | null };
  certificate: { trusted: boolean; problem: string | null; issuer: string | null; validTo: string; protocol: string | null } | null;
  /** The HTTPS home page. */
  site: { finalUrl: string; status: number; headers: Array<[string, string]>; cookies: string[]; html: string } | null;
  /** Where the plain HTTP address ends up. */
  httpFinalUrl: string | null;
  securityTxt: boolean | null;
  /** How long the HTTPS home page took to answer our server, including redirects. */
  responseMs: number | null;
  /** Where the www address ends up. */
  wwwFinalUrl: string | null;
  robots: { status: number; body: string } | null;
  /** The sitemap address that answered, false when none exists. */
  sitemap: string | false | null;
};

export type CheckStatus = "pass" | "warn" | "fail" | "unknown";
export type Check = { group: string; name: string; status: CheckStatus; detail: string; fix: string };

/** Accepts a domain or a full address and returns the bare host name, or null if it is not a public domain name. */
export function normalizeDomain(input: string) {
  const value = input.trim();
  if (!value || value.length > 300) return null;
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`).hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
    return host.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(host) ? host : null;
  } catch { return null; }
}

export function parseRdap(body: string): DomainFacts["registration"] {
  try {
    const data = JSON.parse(body) as { ldhName?: string; status?: string[]; secureDNS?: { delegationSigned?: boolean }; events?: Array<{ eventAction?: string; eventDate?: string }>; entities?: Array<{ roles?: string[]; vcardArray?: [string, Array<[string, unknown, string, unknown]>] }> };
    if (!data.ldhName) return null;
    const event = (action: string) => data.events?.find((item) => item.eventAction === action)?.eventDate ?? null;
    const registrar = data.entities?.find((item) => item.roles?.includes("registrar"))?.vcardArray?.[1]?.find((row) => row[0] === "fn")?.[3];
    return {
      name: data.ldhName.toLowerCase(), registrar: typeof registrar === "string" ? registrar : null,
      created: event("registration"), expires: event("expiration"), statuses: Array.isArray(data.status) ? data.status : [],
      dnssec: typeof data.secureDNS?.delegationSigned === "boolean" ? data.secureDNS.delegationSigned : null,
    };
  } catch { return null; }
}

export const daysUntil = (date: string, now: Date) => Math.floor((new Date(date).getTime() - now.getTime()) / 86_400_000);

const hostOf = (url: string) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ""; } };
const tagAttribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((value) => value !== undefined) ?? null;
export const GROUPS = ["Domain security", "Website security affecting SEO", "HTTP security headers", "SEO security checks", "DNS and infrastructure", "Domain SEO health"] as const;
type Group = (typeof GROUPS)[number];

export function securityChecklist(facts: DomainFacts, now = new Date()) {
  const checks: Check[] = [];
  const add = (group: Group, name: string, status: CheckStatus, detail: string, fix = "") => checks.push({ group, name, status, detail, fix: status === "pass" ? "" : fix });
  const { registration, dns, certificate, site } = facts;
  const expiry = (date: string, failBelow: number, warnBelow: number): CheckStatus => { const days = daysUntil(date, now); return days < failBelow ? "fail" : days < warnBelow ? "warn" : "pass"; };
  const left = (date: string) => { const days = daysUntil(date, now); return days < 0 ? "Expired" : `Expires in ${days} day${days === 1 ? "" : "s"}`; };

  // Domain security
  if (registration?.expires) add("Domain security", "Registration expiry", expiry(registration.expires, 30, 60), left(registration.expires), "Renew the domain and turn on auto-renew.");
  else add("Domain security", "Registration expiry", "unknown", "The registry did not share an expiry date.", "Check the date with your registrar.");
  if (registration?.statuses.length) {
    const locked = registration.statuses.some((status) => /transfer ?prohibited/i.test(status));
    add("Domain security", "Transfer lock", locked ? "pass" : "warn", locked ? "Transfers are locked." : "No transfer lock is listed.", "Turn on the registrar (transfer) lock.");
  } else add("Domain security", "Transfer lock", "unknown", "The registry did not share the domain status.");
  if (registration?.dnssec === undefined || registration.dnssec === null) add("DNS and infrastructure", "DNSSEC", "unknown", "The registry did not say whether DNSSEC is on.");
  else add("DNS and infrastructure", "DNSSEC", registration.dnssec ? "pass" : "warn", registration.dnssec ? "The domain is signed." : "The domain is not signed.", "Enable DNSSEC with your DNS provider and registrar.");
  if (dns.caa === null) add("DNS and infrastructure", "CAA record", "unknown", "The lookup failed.");
  else add("DNS and infrastructure", "CAA record", dns.caa.length ? "pass" : "warn", dns.caa.length ? [...new Set(dns.caa)].join(", ") : "Any certificate authority may issue certificates.", "Add a CAA record naming your certificate authority.");

  if (registration?.statuses.length) {
    const guarded = ["update", "delete"].every((action) => registration.statuses.some((status) => new RegExp(`${action} ?prohibited`, "i").test(status)));
    add("Domain security", "Update and delete lock", guarded ? "pass" : "warn", guarded ? "Changes and deletion are locked." : "Update or delete locks are not listed.", "Ask your registrar to lock updates and deletion.");
  } else add("Domain security", "Update and delete lock", "unknown", "The registry did not share the domain status.");

  // DNS and infrastructure
  if (!dns.nameServers?.length) add("DNS and infrastructure", "Name server redundancy", "unknown", dns.nameServers ? "No name servers are listed for this name." : "The lookup failed.");
  else add("DNS and infrastructure", "Name server redundancy", dns.nameServers.length > 1 ? "pass" : "fail", `${dns.nameServers.length} name server(s).`, "Use at least two name servers.");
  if (dns.ipv6 === null) add("DNS and infrastructure", "IPv6 address", "unknown", "The lookup failed.");
  else if (!dns.ipv6.length && !dns.addresses?.length) add("DNS and infrastructure", "IPv6 address", "unknown", "No web address was found.");
  else add("DNS and infrastructure", "IPv6 address", dns.ipv6.length ? "pass" : "warn", dns.ipv6.length ? "An IPv6 address is published." : "Only IPv4 was found.", "Add an AAAA record if your host supports IPv6.");
  if (dns.mail === null) add("DNS and infrastructure", "Mail servers", "unknown", "The lookup failed.");
  else if (dns.mail.length === 1 && dns.mail[0] === ".") add("DNS and infrastructure", "Mail servers", "pass", "The domain states that it receives no email (null MX).");
  else add("DNS and infrastructure", "Mail servers", dns.mail.length ? "pass" : "warn", dns.mail.length ? dns.mail.join(", ") : "No MX record.", "Add MX records if this domain should receive email.");

  // Email
  if (dns.txt === null) add("Domain security", "SPF", "unknown", "The lookup failed.");
  else {
    const spf = dns.txt.filter((record) => /^v=spf1(\s|$)/i.test(record));
    const strict = spf.length === 1 && /(\s[-~]all\b|\sredirect=)/i.test(spf[0]);
    add("Domain security", "SPF", spf.length > 1 || (spf[0] && /\s\+?all(\s|$)/i.test(spf[0])) ? "fail" : !spf.length ? "fail" : strict ? "pass" : "warn",
      spf.length > 1 ? "More than one SPF record, so receivers ignore them." : spf[0] ?? "No SPF record.",
      "Publish one SPF record ending in -all or ~all. If the domain sends no email, use v=spf1 -all.");
  }
  if (dns.dmarc === null) add("Domain security", "DMARC", "unknown", "The lookup failed.");
  else {
    const records = dns.dmarc.filter((record) => /^v=DMARC1\b/i.test(record));
    const policy = records.length === 1 ? /(?:^|;)\s*p\s*=\s*(none|quarantine|reject)/i.exec(records[0])?.[1]?.toLowerCase() : undefined;
    add("Domain security", "DMARC", !policy ? "fail" : policy === "none" ? "warn" : "pass", records[0] ?? "No DMARC record.",
      policy === "none" ? "After reviewing reports, move the policy to quarantine or reject." : "Publish one DMARC record at _dmarc with a policy, starting with p=none and a report address.");
  }

  // HTTPS
  if (!certificate) add("Website security affecting SEO", "Certificate", "unknown", "No secure connection could be made on port 443.", "Check that the website serves HTTPS.");
  else {
    add("Website security affecting SEO", "Certificate", certificate.trusted ? "pass" : "fail", certificate.trusted ? `Trusted${certificate.issuer ? `, issued by ${certificate.issuer}` : ""}` : `Not trusted: ${certificate.problem ?? "unknown reason"}`, "Install a valid certificate that covers this domain, with its full chain.");
    add("Website security affecting SEO", "Certificate expiry", expiry(certificate.validTo, 7, 21), left(certificate.validTo), "Renew the certificate and automate renewal.");
    if (certificate.protocol) add("Website security affecting SEO", "TLS version", /TLSv1\.[23]/.test(certificate.protocol) ? "pass" : "fail", certificate.protocol, "Support TLS 1.2 or 1.3 and turn off older versions.");
  }
  if (facts.httpFinalUrl === null) add("Website security affecting SEO", "HTTP redirects to HTTPS", "unknown", "The HTTP address did not answer.");
  else add("Website security affecting SEO", "HTTP redirects to HTTPS", facts.httpFinalUrl.startsWith("https:") ? "pass" : "fail", `Ends at ${facts.httpFinalUrl}`, "Redirect every HTTP address to HTTPS with a permanent redirect.");

  // Website
  // An error page (often a bot block) does not show what visitors receive.
  const page = site && site.status < 400 ? site : null;
  const unread = site ? `The home page answered ${site.status}, so this was not checked.`
    : certificate && !certificate.trusted ? "The home page was not read because its certificate is not trusted." : "The home page could not be read.";
  const headerRows = page ? securityHeaders(new Headers(page.headers), page.finalUrl).rows.filter((row) => row.name !== "HTTPS") : null;
  for (const name of ["Strict-Transport-Security", "Content-Security-Policy (script rules)", "X-Content-Type-Options", "Clickjacking protection", "Referrer-Policy", "Permissions-Policy"]) {
    const row = headerRows?.find((item) => item.name === name);
    if (!row) add("HTTP security headers", name, "unknown", unread);
    else add("HTTP security headers", name, row.ok ? "pass" : name === "Strict-Transport-Security" ? "fail" : "warn", row.value ?? "Not sent.", row.fix);
  }
  if (!page) for (const name of ["Mixed content", "Cookie flags", "Software versions hidden"]) add("Website security affecting SEO", name, "unknown", unread);
  else {
    const insecure = page.html.match(/<(?:script|img|iframe|audio|video|source)\b[^>]*?\ssrc\s*=\s*["']http:\/\/[^"']+|<link\b(?=[^>]*rel\s*=\s*["']?stylesheet)[^>]*?\shref\s*=\s*["']http:\/\/[^"']+/gi) ?? [];
    add("Website security affecting SEO", "Mixed content", insecure.length ? "fail" : "pass", insecure.length ? `${insecure.length} file(s) on the home page load over HTTP.` : "No insecure files found on the home page.", "Load every script, style, image and frame over HTTPS.");
    const weak = page.cookies.filter((cookie) => !/;\s*secure\b/i.test(cookie) || !/;\s*httponly\b/i.test(cookie) || !/;\s*samesite=/i.test(cookie)).map((cookie) => cookie.split("=")[0]);
    add("Website security affecting SEO", "Cookie flags", weak.length ? "warn" : "pass", weak.length ? `Missing Secure, HttpOnly or SameSite: ${weak.slice(0, 6).join(", ")}` : page.cookies.length ? "All cookies on the home page set the three flags." : "The home page sets no cookies.", "Set Secure and SameSite on cookies, and HttpOnly where scripts do not need them.");
    const headers = new Headers(page.headers);
    const exposed = [headers.get("server"), headers.get("x-powered-by")].filter((value, index): value is string => Boolean(value) && (index === 1 || /\d+\.\d+/.test(value!)));
    add("Website security affecting SEO", "Software versions hidden", exposed.length ? "warn" : "pass", exposed.length ? `The server reveals: ${exposed.join(", ")}` : "No software versions found in the headers.", "Remove X-Powered-By and version numbers from the Server header.");
  }
  const opener = page && new Headers(page.headers).get("cross-origin-opener-policy");
  if (!page) add("HTTP security headers", "Cross-Origin-Opener-Policy", "unknown", unread);
  else add("HTTP security headers", "Cross-Origin-Opener-Policy", opener ? "pass" : "warn", opener || "Not sent.", "Send same-origin, or same-origin-allow-popups if you use sign-in popups.");

  // SEO security checks
  const seo = "SEO security checks";
  if (!page) for (const name of ["Home page can be indexed", "Canonical address", "Hidden or redirected content"]) add(seo, name, "unknown", unread);
  else {
    const tags: string[] = page.html.replace(/<!--[\s\S]*?-->/g, "").match(/<(?:meta|link|iframe)\b[^>]*>/gi) ?? [];
    const noindex = /\b(noindex|none)\b/i;
    const blocked = noindex.test(new Headers(page.headers).get("x-robots-tag") ?? "")
      || tags.some((tag) => /^<meta/i.test(tag) && /^(robots|googlebot)$/i.test(tagAttribute(tag, "name") ?? "") && noindex.test(tagAttribute(tag, "content") ?? ""));
    add(seo, "Home page can be indexed", blocked ? "fail" : "pass", blocked ? "The home page tells search engines not to index it." : "No noindex rule found.", "Remove noindex from the robots meta tag and X-Robots-Tag header.");
    /** The full address, when it points outside this domain. */
    const foreign = (url: string) => { try { const full = new URL(url, page.finalUrl).href; return /^https?:/.test(full) && !sameSite(full, facts.domain) ? full : null; } catch { return null; } };
    const link = tags.find((tag) => /^<link/i.test(tag) && tagAttribute(tag, "rel")?.toLowerCase() === "canonical");
    let canonical = "";
    try { const href = link && tagAttribute(link, "href"); if (href) canonical = new URL(href, page.finalUrl).href; } catch { canonical = ""; }
    const elsewhere = canonical !== "" && foreign(canonical) !== null;
    add(seo, "Canonical address", elsewhere ? "fail" : !canonical || canonical.startsWith("http:") ? "warn" : "pass", canonical || "No canonical tag.",
      elsewhere ? "The canonical points to another domain. Confirm this is intended, otherwise check for tampering." : "Add a canonical tag using the HTTPS address.");
    const suspicious = tags.flatMap((tag) => {
      if (/^<meta/i.test(tag) && tagAttribute(tag, "http-equiv")?.toLowerCase() === "refresh") {
        const target = /url\s*=\s*['"]?([^'";]+)/i.exec(tagAttribute(tag, "content") ?? "")?.[1];
        const url = target && foreign(target);
        return url ? [`redirects to ${url}`] : [];
      }
      if (!/^<iframe/i.test(tag)) return [];
      const hidden = /display\s*:\s*none|visibility\s*:\s*hidden/i.test(tagAttribute(tag, "style") ?? "") || ["width", "height"].some((name) => tagAttribute(tag, name) === "0");
      const url = hidden ? foreign(tagAttribute(tag, "src") ?? "") : null;
      // Tag managers use a hidden frame on purpose.
      return url && !/(^|\.)googletagmanager\.com$/.test(hostOf(url)) ? [`hidden frame from ${hostOf(url)}`] : [];
    });
    add(seo, "Hidden or redirected content", suspicious.length ? "warn" : "pass", suspicious.length ? suspicious.slice(0, 4).join("; ") : "No off-site refresh or hidden frames found.", "Confirm you added these. Unknown ones can be a sign of a hacked site.");
  }
  if (!site) add(seo, "Stays on your domain", "unknown", unread);
  else add(seo, "Stays on your domain", sameSite(site.finalUrl, facts.domain) ? "pass" : "fail", `The home page ends at ${site.finalUrl}`, "If you did not set up this redirect, check your DNS and server for tampering.");
  if (!page || facts.wwwFinalUrl === null) add(seo, "One www version", "unknown", "Both addresses could not be compared.");
  else {
    const same = hostOf(page.finalUrl) === hostOf(facts.wwwFinalUrl);
    add(seo, "One www version", same ? "pass" : "warn", same ? `Both end at ${hostOf(page.finalUrl)}.` : `${hostOf(page.finalUrl)} and ${hostOf(facts.wwwFinalUrl)} are served separately.`, "Redirect one version to the other with a permanent redirect.");
  }
  const { robots } = facts;
  const published = robots !== null && robots.status < 400;
  const absent = robots !== null && (robots.status === 404 || robots.status === 410);
  if (!published && !absent) add(seo, "Googlebot allowed", "unknown", "robots.txt could not be read.");
  else {
    const allowed = !published || testRobots(robots.body, "Googlebot", "/").allowed;
    add(seo, "Googlebot allowed", allowed ? "pass" : "fail", allowed ? "The home page is open to Googlebot." : "robots.txt blocks the home page.", "Remove the Disallow rule that covers the home page.");
  }

  // Domain SEO health
  const health = "Domain SEO health";
  if (!site || [401, 403, 429].includes(site.status)) add(health, "Website available", "unknown", site ? `The server refused our request (${site.status}).` : "The home page did not answer our request.");
  else add(health, "Website available", site.status < 400 ? "pass" : "fail", `The home page answered ${site.status}.`, "Fix the server so the home page returns 200.");
  if (!page || facts.responseMs === null) add(health, "Response time", "unknown", unread);
  else add(health, "Response time", facts.responseMs < 1500 ? "pass" : facts.responseMs < 4000 ? "warn" : "fail", `${(facts.responseMs / 1000).toFixed(1)} seconds from our server.`, "Add caching or a CDN and reduce server work.");
  if (!published && !absent) add(health, "robots.txt", "unknown", "robots.txt could not be read.");
  else add(health, "robots.txt", published ? "pass" : "warn", published ? "Published." : "No robots.txt file.", "Publish a robots.txt that lists your sitemap.");
  if (facts.sitemap === null) add(health, "XML sitemap", "unknown", "The sitemap could not be requested.");
  else add(health, "XML sitemap", facts.sitemap ? "pass" : "warn", facts.sitemap || "No sitemap found.", "Publish a sitemap and list it in robots.txt.");

  if (facts.securityTxt === null) add("Website security affecting SEO", "security.txt", "unknown", "The file could not be requested.");
  else add("Website security affecting SEO", "security.txt", facts.securityTxt ? "pass" : "warn", facts.securityTxt ? "Published." : "No contact file for security reports.", "Publish /.well-known/security.txt with Contact and Expires lines.");

  checks.sort((a, b) => GROUPS.indexOf(a.group as Group) - GROUPS.indexOf(b.group as Group));

  const count = (status: CheckStatus) => checks.filter((check) => check.status === status).length;
  const counts = { pass: count("pass"), warn: count("warn"), fail: count("fail"), unknown: count("unknown") };
  const checked = counts.pass + counts.warn + counts.fail;
  return { checks, counts, score: checked ? Math.round(((counts.pass + counts.warn / 2) / checked) * 100) : null };
}

export type CheckSnapshot = { checkedAt: string; score: number | null; statuses: Array<[string, CheckStatus]> };

/** Checks whose result differs from an earlier run. A check that was not read in either run is not a change. */
export function changedChecks(previous: CheckSnapshot["statuses"], current: CheckSnapshot["statuses"]) {
  const before = new Map(previous);
  return current.flatMap(([name, to]) => { const from = before.get(name); return from && from !== to && from !== "unknown" && to !== "unknown" ? [{ name, from, to }] : []; });
}
