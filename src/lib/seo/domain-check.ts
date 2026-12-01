/**
 * Domain overview and security checklist. Pure functions over public facts about a domain.
 * A fact that could not be read is `null` and its check is "unknown": it is never counted as a failure.
 */
import { securityHeaders } from "./toolbox";

export type DomainFacts = {
  domain: string;
  /** The registry record, from RDAP. Null when the registry did not answer. */
  registration: { name: string; registrar: string | null; created: string | null; expires: string | null; statuses: string[]; dnssec: boolean | null } | null;
  dns: { addresses: string[] | null; nameServers: string[] | null; mail: string[] | null; txt: string[] | null; dmarc: string[] | null; caa: string[] | null };
  certificate: { trusted: boolean; problem: string | null; issuer: string | null; validTo: string; protocol: string | null } | null;
  /** The HTTPS home page. */
  site: { finalUrl: string; status: number; headers: Array<[string, string]>; cookies: string[]; html: string } | null;
  /** Where the plain HTTP address ends up. */
  httpFinalUrl: string | null;
  securityTxt: boolean | null;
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

export function securityChecklist(facts: DomainFacts, now = new Date()) {
  const checks: Check[] = [];
  const add = (group: string, name: string, status: CheckStatus, detail: string, fix = "") => checks.push({ group, name, status, detail, fix: status === "pass" ? "" : fix });
  const { registration, dns, certificate, site } = facts;
  const expiry = (date: string, failBelow: number, warnBelow: number): CheckStatus => { const days = daysUntil(date, now); return days < failBelow ? "fail" : days < warnBelow ? "warn" : "pass"; };
  const left = (date: string) => { const days = daysUntil(date, now); return days < 0 ? "Expired" : `Expires in ${days} day${days === 1 ? "" : "s"}`; };

  // Domain registration
  if (registration?.expires) add("Domain", "Registration expiry", expiry(registration.expires, 30, 60), left(registration.expires), "Renew the domain and turn on auto-renew.");
  else add("Domain", "Registration expiry", "unknown", "The registry did not share an expiry date.", "Check the date with your registrar.");
  if (registration?.statuses.length) {
    const locked = registration.statuses.some((status) => /transfer ?prohibited/i.test(status));
    add("Domain", "Transfer lock", locked ? "pass" : "warn", locked ? "Transfers are locked." : "No transfer lock is listed.", "Turn on the registrar (transfer) lock.");
  } else add("Domain", "Transfer lock", "unknown", "The registry did not share the domain status.");
  if (registration?.dnssec === undefined || registration.dnssec === null) add("Domain", "DNSSEC", "unknown", "The registry did not say whether DNSSEC is on.");
  else add("Domain", "DNSSEC", registration.dnssec ? "pass" : "warn", registration.dnssec ? "The domain is signed." : "The domain is not signed.", "Enable DNSSEC with your DNS provider and registrar.");
  if (dns.caa === null) add("Domain", "CAA record", "unknown", "The lookup failed.");
  else add("Domain", "CAA record", dns.caa.length ? "pass" : "warn", dns.caa.length ? [...new Set(dns.caa)].join(", ") : "Any certificate authority may issue certificates.", "Add a CAA record naming your certificate authority.");

  // Email
  if (dns.txt === null) add("Email", "SPF", "unknown", "The lookup failed.");
  else {
    const spf = dns.txt.filter((record) => /^v=spf1(\s|$)/i.test(record));
    const strict = spf.length === 1 && /(\s[-~]all\b|\sredirect=)/i.test(spf[0]);
    add("Email", "SPF", spf.length > 1 || (spf[0] && /\s\+?all(\s|$)/i.test(spf[0])) ? "fail" : !spf.length ? "fail" : strict ? "pass" : "warn",
      spf.length > 1 ? "More than one SPF record, so receivers ignore them." : spf[0] ?? "No SPF record.",
      "Publish one SPF record ending in -all or ~all. If the domain sends no email, use v=spf1 -all.");
  }
  if (dns.dmarc === null) add("Email", "DMARC", "unknown", "The lookup failed.");
  else {
    const records = dns.dmarc.filter((record) => /^v=DMARC1\b/i.test(record));
    const policy = records.length === 1 ? /(?:^|;)\s*p\s*=\s*(none|quarantine|reject)/i.exec(records[0])?.[1]?.toLowerCase() : undefined;
    add("Email", "DMARC", !policy ? "fail" : policy === "none" ? "warn" : "pass", records[0] ?? "No DMARC record.",
      policy === "none" ? "After reviewing reports, move the policy to quarantine or reject." : "Publish one DMARC record at _dmarc with a policy, starting with p=none and a report address.");
  }

  // HTTPS
  if (!certificate) add("HTTPS", "Certificate", "unknown", "No secure connection could be made on port 443.", "Check that the website serves HTTPS.");
  else {
    add("HTTPS", "Certificate", certificate.trusted ? "pass" : "fail", certificate.trusted ? `Trusted${certificate.issuer ? `, issued by ${certificate.issuer}` : ""}` : `Not trusted: ${certificate.problem ?? "unknown reason"}`, "Install a valid certificate that covers this domain, with its full chain.");
    add("HTTPS", "Certificate expiry", expiry(certificate.validTo, 7, 21), left(certificate.validTo), "Renew the certificate and automate renewal.");
    if (certificate.protocol) add("HTTPS", "TLS version", /TLSv1\.[23]/.test(certificate.protocol) ? "pass" : "fail", certificate.protocol, "Support TLS 1.2 or 1.3 and turn off older versions.");
  }
  if (facts.httpFinalUrl === null) add("HTTPS", "HTTP redirects to HTTPS", "unknown", "The HTTP address did not answer.");
  else add("HTTPS", "HTTP redirects to HTTPS", facts.httpFinalUrl.startsWith("https:") ? "pass" : "fail", `Ends at ${facts.httpFinalUrl}`, "Redirect every HTTP address to HTTPS with a permanent redirect.");

  // Website
  // An error page (often a bot block) does not show what visitors receive.
  const page = site && site.status < 400 ? site : null;
  const unread = site ? `The home page answered ${site.status}, so this was not checked.` : "The home page could not be read.";
  const headerRows = page ? securityHeaders(new Headers(page.headers), page.finalUrl).rows.filter((row) => row.name !== "HTTPS") : null;
  for (const name of ["Strict-Transport-Security", "Content-Security-Policy (script rules)", "X-Content-Type-Options", "Clickjacking protection", "Referrer-Policy", "Permissions-Policy"]) {
    const row = headerRows?.find((item) => item.name === name);
    if (!row) add("Security headers", name, "unknown", unread);
    else add("Security headers", name, row.ok ? "pass" : name === "Strict-Transport-Security" ? "fail" : "warn", row.value ?? "Not sent.", row.fix);
  }
  if (!page) for (const name of ["Mixed content", "Cookie flags", "Software versions hidden"]) add("Website", name, "unknown", unread);
  else {
    const insecure = page.html.match(/<(?:script|img|iframe|audio|video|source)\b[^>]*?\ssrc\s*=\s*["']http:\/\/[^"']+|<link\b(?=[^>]*rel\s*=\s*["']?stylesheet)[^>]*?\shref\s*=\s*["']http:\/\/[^"']+/gi) ?? [];
    add("Website", "Mixed content", insecure.length ? "fail" : "pass", insecure.length ? `${insecure.length} file(s) on the home page load over HTTP.` : "No insecure files found on the home page.", "Load every script, style, image and frame over HTTPS.");
    const weak = page.cookies.filter((cookie) => !/;\s*secure\b/i.test(cookie) || !/;\s*httponly\b/i.test(cookie) || !/;\s*samesite=/i.test(cookie)).map((cookie) => cookie.split("=")[0]);
    add("Website", "Cookie flags", weak.length ? "warn" : "pass", weak.length ? `Missing Secure, HttpOnly or SameSite: ${weak.slice(0, 6).join(", ")}` : page.cookies.length ? "All cookies on the home page set the three flags." : "The home page sets no cookies.", "Set Secure and SameSite on cookies, and HttpOnly where scripts do not need them.");
    const headers = new Headers(page.headers);
    const exposed = [headers.get("server"), headers.get("x-powered-by")].filter((value, index): value is string => Boolean(value) && (index === 1 || /\d+\.\d+/.test(value!)));
    add("Website", "Software versions hidden", exposed.length ? "warn" : "pass", exposed.length ? `The server reveals: ${exposed.join(", ")}` : "No software versions found in the headers.", "Remove X-Powered-By and version numbers from the Server header.");
  }
  if (facts.securityTxt === null) add("Website", "security.txt", "unknown", "The file could not be requested.");
  else add("Website", "security.txt", facts.securityTxt ? "pass" : "warn", facts.securityTxt ? "Published." : "No contact file for security reports.", "Publish /.well-known/security.txt with Contact and Expires lines.");

  const count = (status: CheckStatus) => checks.filter((check) => check.status === status).length;
  const counts = { pass: count("pass"), warn: count("warn"), fail: count("fail"), unknown: count("unknown") };
  const checked = counts.pass + counts.warn + counts.fail;
  return { checks, counts, score: checked ? Math.round(((counts.pass + counts.warn / 2) / checked) * 100) : null };
}
