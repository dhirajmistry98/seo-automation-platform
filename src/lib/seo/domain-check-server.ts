/** Collects public facts about a domain: DNS records, the registry record, the certificate and the home page. */
import { Resolver } from "node:dns/promises";
import { connect } from "node:tls";
import { safeGet } from "./crawler";
import { resolvePublicUrl, type PublicAddress } from "./url-security";
import { parseRdap, type DomainFacts } from "./domain-check";

/** An empty list means the record does not exist; null means the lookup itself failed. */
const records = <T>(lookup: Promise<T[]>) => lookup.catch((error: NodeJS.ErrnoException) => (error.code === "ENODATA" || error.code === "ENOTFOUND" ? [] as T[] : null));

function certificate(domain: string, address: PublicAddress) {
  return new Promise<DomainFacts["certificate"]>((resolve) => {
    // Certificate errors are accepted here so they can be reported; nothing is sent over this connection.
    const socket = connect({ host: address.address, port: 443, servername: domain, rejectUnauthorized: false, timeout: 6_000 }, () => {
      const peer = socket.getPeerCertificate();
      const issuer = [peer.issuer?.O].flat()[0] ?? null;
      resolve(peer.valid_to ? { trusted: socket.authorized, problem: socket.authorized ? null : String(socket.authorizationError), issuer, validTo: new Date(peer.valid_to).toISOString(), protocol: socket.getProtocol() } : null);
      socket.destroy();
    });
    socket.on("timeout", () => { socket.destroy(); resolve(null); });
    socket.on("error", () => resolve(null));
  });
}

/** Asks the registry about the name, then its parents, so a subdomain reports its registered domain. */
async function registration(domain: string) {
  const labels = domain.split(".");
  for (let start = 0; start <= Math.min(labels.length - 2, 2); start++) {
    const result = await safeGet(`https://rdap.org/domain/${labels.slice(start).join(".")}`).catch(() => null);
    if (result?.response.ok) return parseRdap(result.body);
    if (result?.response.status !== 404) return null;
  }
  return null;
}

/** Throws when the domain points at a private network. */
export async function domainFacts(domain: string): Promise<DomainFacts> {
  const resolver = new Resolver({ timeout: 4_000, tries: 2 });
  // A domain used only for email has no web address; its other records are still worth checking.
  const web = await resolvePublicUrl(`https://${domain}`).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOTFOUND" || error.code === "ENODATA") return null;
    throw error;
  });
  const registry = await registration(domain);
  const names = [...new Set([domain, registry?.name].filter((name): name is string => Boolean(name)))];
  /** The first name, from the domain up to its registered domain, that has matching records. */
  async function inherited(find: (name: string) => Promise<string[] | null>) {
    let found: string[] | null = [];
    for (const name of names) { found = await find(name); if (found === null || found.length) break; }
    return found;
  }
  const txtOf = (name: string) => records(resolver.resolveTxt(name)).then((rows) => rows && rows.map((parts) => parts.join("")));
  const [nameServers, mail, txt, dmarc, caa, cert, page, plain, contact] = await Promise.all([
    records(resolver.resolveNs(registry?.name ?? domain)),
    records(resolver.resolveMx(domain)),
    txtOf(domain),
    inherited((name) => txtOf(`_dmarc.${name}`).then((rows) => rows && rows.filter((row) => /^v=DMARC1\b/i.test(row)))),
    inherited((name) => records(resolver.resolveCaa(name)).then((rows) => rows && rows.map((row) => row.issue ?? row.issuewild ?? row.iodef ?? "").filter(Boolean))),
    web ? certificate(domain, web.addresses[0]) : null,
    web ? safeGet(`https://${domain}/`).catch(() => null) : null,
    web ? safeGet(`http://${domain}/`).catch(() => null) : null,
    web ? safeGet(`https://${domain}/.well-known/security.txt`).catch(() => null) : null,
  ]);
  return {
    domain,
    registration: registry,
    dns: { addresses: web ? web.addresses.map((item) => item.address) : [], nameServers, mail: mail && mail.sort((a, b) => a.priority - b.priority).map((item) => item.exchange).filter(Boolean), txt, dmarc, caa },
    certificate: cert,
    site: page && { finalUrl: page.finalUrl, status: page.response.status, headers: [...page.response.headers].filter(([name]) => name !== "set-cookie"), cookies: page.response.headers.getSetCookie(), html: page.body },
    httpFinalUrl: plain ? plain.finalUrl : null,
    // A refusal or server error does not show whether the file exists.
    securityTxt: !contact ? null : contact.response.ok ? /^contact:/im.test(contact.body) : contact.response.status === 404 || contact.response.status === 410 ? false : null,
  };
}
