import test from "node:test";
import assert from "node:assert/strict";
import { GROUPS, changedChecks, normalizeDomain, parseRdap, securityChecklist } from "../../src/lib/seo/domain-check.ts";

const unknown = { domain: "example.com", registration: null, dns: { addresses: [], ipv6: null, nameServers: null, mail: null, txt: null, dmarc: null, caa: null }, certificate: null, site: null, httpFinalUrl: null, securityTxt: null, responseMs: null, wwwFinalUrl: null, robots: null, sitemap: null };
const status = (facts, name) => securityChecklist({ ...unknown, ...facts }, new Date("2026-01-01")).checks.find((item) => item.name === name).status;
const dns = (part) => ({ dns: { ...unknown.dns, ...part } });

test("domain: accepts names and addresses, rejects everything else", () => {
  assert.equal(normalizeDomain(" https://WWW.Example.co.in/page?x=1 "), "example.co.in");
  for (const bad of ["", "localhost", "127.0.0.1", "http://[::1]/", "not a domain", "-a.com"]) assert.equal(normalizeDomain(bad), null, bad);
});
test("domain: facts that could not be read are never failures", () => {
  const result = securityChecklist(unknown);
  assert.equal(result.counts.unknown, result.checks.length);
  assert.equal(result.score, null);
});
test("domain: SPF and DMARC", () => {
  assert.equal(status(dns({ txt: ["v=spf1 include:_spf.google.com ~all"] }), "SPF"), "pass");
  assert.equal(status(dns({ txt: ["v=spf1 +all"] }), "SPF"), "fail");
  assert.equal(status(dns({ txt: ["v=spf1 -all", "v=spf1 ~all"] }), "SPF"), "fail");
  assert.equal(status(dns({ txt: ["v=spf1 ?all"] }), "SPF"), "warn");
  assert.equal(status(dns({ dmarc: ["v=DMARC1; p=none; sp=reject"] }), "DMARC"), "warn");
  assert.equal(status(dns({ dmarc: ["v=DMARC1; p=reject"] }), "DMARC"), "pass");
  assert.equal(status(dns({ dmarc: [] }), "DMARC"), "fail");
});
test("domain: expiry, error pages and insecure files", () => {
  const registration = parseRdap(JSON.stringify({ ldhName: "EXAMPLE.COM", status: ["client transfer prohibited"], secureDNS: { delegationSigned: false }, events: [{ eventAction: "expiration", eventDate: "2026-01-15" }] }));
  assert.equal(status({ registration }, "Registration expiry"), "fail");
  assert.equal(status({ registration }, "Transfer lock"), "pass");
  const site = { finalUrl: "https://example.com/", status: 200, headers: [], cookies: ["id=1; Path=/"], html: '<a href="http://other.test">x</a><script src="http://cdn.test/a.js"></script>' };
  assert.equal(status({ site }, "Mixed content"), "fail");
  assert.equal(status({ site }, "Cookie flags"), "warn");
  assert.equal(status({ site: { ...site, status: 403 } }, "Strict-Transport-Security"), "unknown");
});
test("domain: SEO security checks", () => {
  const site = { finalUrl: "https://example.com/", status: 200, headers: [], cookies: [], html: '<meta name="robots" content="noindex"><link rel="canonical" href="https://other.test/"><iframe src="https://bad.test/x" width="0"></iframe>' };
  assert.equal(status({ site }, "Home page can be indexed"), "fail");
  assert.equal(status({ site }, "Canonical address"), "fail");
  assert.equal(status({ site }, "Hidden or redirected content"), "warn");
  const clean = { ...site, html: '<link rel="canonical" href="/"><!-- <meta name="robots" content="noindex"> --><iframe src="https://www.googletagmanager.com/ns.html" height="0"></iframe>' };
  for (const name of ["Home page can be indexed", "Canonical address", "Hidden or redirected content", "Stays on your domain"]) assert.equal(status({ site: clean }, name), "pass", name);
  assert.equal(status({ robots: { status: 200, body: "User-agent: *\nDisallow: /" } }, "Googlebot allowed"), "fail");
  assert.equal(status({ robots: { status: 404, body: "" } }, "Googlebot allowed"), "pass");
  assert.equal(status({ robots: { status: 503, body: "" } }, "Googlebot allowed"), "unknown");
});
test("domain: six sections and change tracking", () => {
  assert.deepEqual([...new Set(securityChecklist(unknown).checks.map((item) => item.group))], [...GROUPS]);
  assert.deepEqual(changedChecks([["A", "pass"], ["B", "pass"]], [["A", "fail"], ["B", "unknown"]]), [{ name: "A", from: "pass", to: "fail" }]);
});
test("domain: IPv6 comes from DNS, and a null MX is a valid setting", () => {
  assert.equal(status(dns({ addresses: ["93.184.216.34"], ipv6: ["2606:2800::1"] }), "IPv6 address"), "pass");
  assert.equal(status(dns({ addresses: ["93.184.216.34"], ipv6: [] }), "IPv6 address"), "warn");
  assert.equal(status(dns({ mail: ["."] }), "Mail servers"), "pass");
  assert.equal(status(dns({ mail: [] }), "Mail servers"), "warn");
});
