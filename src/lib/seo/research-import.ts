/** Import formats are deliberately explicit: an uploaded sample is not a complete search index. */
export const IMPORT_KINDS = ["import_keywords", "import_positions", "import_backlinks", "import_maps", "import_overview"] as const;
export type ImportKind = typeof IMPORT_KINDS[number];
export type ImportRow = Record<string, string | number | null>;
export const IMPORT_LABELS: Record<ImportKind, string> = {
  import_keywords: "Keyword and competitor data", import_positions: "Independent rankings",
  import_backlinks: "Discovered backlinks", import_maps: "Maps ranking grid", import_overview: "Domain trend history",
};
export const IMPORT_HEADERS: Record<ImportKind, string[]> = {
  import_keywords: ["Keyword", "Position", "Search Volume", "Keyword Difficulty", "CPC", "URL", "Intent", "SERP Features"],
  import_positions: ["Keyword", "Position", "URL"],
  import_backlinks: ["Source URL", "Target URL", "Anchor", "Source country", "Nofollow", "Status", "First Seen", "Last Seen"],
  import_maps: ["Keyword", "Latitude", "Longitude", "Position"],
  import_overview: ["Date", "Organic Traffic", "Organic Keywords", "Referring Domains", "AI Visibility", "Mentions"],
};
const MAX_ROWS = 1000;
const key = (value: string) => value.trim().toLowerCase().replace(/[\s_()%.-]+/g, "");
const aliases: Record<string, string[]> = {
  keyword: ["keyword", "query", "searchterm"], position: ["position", "rank", "currentposition"],
  volume: ["searchvolume", "volume"], difficulty: ["keyworddifficulty", "difficulty", "kd"], cpc: ["cpc", "cpcusd"],
  url: ["url", "landingpage", "rankingurl"], intent: ["intent", "searchintent"], serpFeatures: ["serpfeatures", "serpfeature", "features"], sourceUrl: ["sourceurl", "sourcepageurl"], targetUrl: ["targeturl", "targetpageurl"],
  anchor: ["anchor", "anchortext"], sourceCountry: ["sourcecountry", "referringdomaincountry", "referringpagecountry", "referringpageipcountry", "domaincountry", "country"], nofollow: ["nofollow", "isnofollow"], status: ["status", "linkstatus"],
  firstSeen: ["firstseen", "firstseenat"], lastSeen: ["lastseen", "lastseenat"],
  latitude: ["latitude", "lat"], longitude: ["longitude", "lon", "lng"],
  date: ["date", "month"], organicTraffic: ["organictraffic", "traffic"], organicKeywords: ["organickeywords", "keywords"], referringDomains: ["referringdomains", "refdomains"], aiVisibility: ["aivisibility"], mentions: ["mentions"],
};
export class ImportError extends Error {}

/** RFC 4180 quoting, including escaped quotes and multiline fields; accepts common export delimiters. */
export function parseCsv(input: string): string[][] {
  if (new TextEncoder().encode(input).length > 1_000_000) throw new ImportError("Use a CSV file smaller than 1 MB.");
  const csv = input.replace(/^\uFEFF/, "");
  const first = csv.split(/\r?\n/, 1)[0];
  const delimiter = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = []; let row: string[] = []; let field = ""; let quoted = false; let closed = false;
  function endField() { if (field.length > 4096) throw new ImportError("A CSV cell exceeds 4,096 characters."); row.push(field.trim()); field = ""; closed = false; }
  function endRow() { endField(); if (row.some(Boolean)) rows.push(row); row = []; if (rows.length > MAX_ROWS + 1) throw new ImportError("Import at most 1,000 rows at a time."); }
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (quoted) { if (ch === '"') { if (csv[i + 1] === '"') { field += '"'; i++; } else { quoted = false; closed = true; } } else field += ch; continue; }
    if (ch === '"') { if (field || closed) throw new ImportError("Invalid CSV quoting."); quoted = true; }
    else if (ch === delimiter) endField();
    else if (ch === "\n" || ch === "\r") { endRow(); if (ch === "\r" && csv[i + 1] === "\n") i++; }
    else if (closed) { if (ch !== " " && ch !== "\t") throw new ImportError("Unexpected text after a quoted CSV cell."); }
    else field += ch;
  }
  if (quoted) throw new ImportError("A quoted CSV cell is not closed.");
  if (field || row.length || closed) endRow();
  if (rows.length < 2) throw new ImportError("The CSV must include column names and at least one data row.");
  if (rows[0].length > 100) throw new ImportError("The CSV has too many columns.");
  if (rows.some((r) => r.length !== rows[0].length)) throw new ImportError("Every CSV row must have the same number of columns as the header.");
  return rows;
}
function number(value: string, name: string, max: number, min = 0): number | null {
  if (!value || /^(?:n\/a|not found|not ranked|unranked|—|-)$/i.test(value)) return null;
  const normalized = value.replace(/,/g, "").replace(/^\$/, "").replace(/%$/, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) throw new ImportError(`${name} must be a number or blank.`);
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < min || n > max) throw new ImportError(`${name} must be between ${min} and ${max}.`);
  return n;
}
function position(value: string) { const n = number(value, "Position", 1000, 1); if (n !== null && !Number.isInteger(n)) throw new ImportError("Independent positions must be whole numbers. Import Search Console averages through the Google integration."); return n; }
function safeUrl(value: string, required = false): string {
  if (!value && !required) return "";
  try { const u = new URL(value); if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || value.length > 2048) throw new Error(); return u.toString(); }
  catch { throw new ImportError("URLs must be complete HTTP or HTTPS addresses without credentials."); }
}
export function parseResearchImport(kind: ImportKind, csv: string, targetDomain: string): ImportRow[] {
  const [header, ...data] = parseCsv(csv);
  const normalized = header.map(key);
  if (new Set(normalized).size !== normalized.length) throw new ImportError("Duplicate column names are not supported.");
  const columns = Object.fromEntries(Object.entries(aliases).map(([name, names]) => [name, normalized.findIndex((h) => names.includes(h))]));
  const required = kind === "import_overview" ? ["date"] : kind === "import_backlinks" ? ["sourceUrl", "targetUrl"] : kind === "import_maps" ? ["keyword", "latitude", "longitude", "position"] : kind === "import_positions" ? ["keyword", "position"] : ["keyword"];
  for (const name of required) if (columns[name] < 0) throw new ImportError(`Missing column: ${name}. Download the template for this report.`);
  const seen = new Set<string>();
  return data.map((values, index) => {
    try {
      const v = (name: string) => columns[name] >= 0 ? values[columns[name]] : "";
      let result: ImportRow;
      if (kind === "import_overview") {
        const date = /^\d{4}-\d{2}$/.test(v("date")) ? v("date") + "-01" : v("date");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new ImportError("Date must be YYYY-MM-DD or YYYY-MM.");
        result = { date };
        for (const name of ["organicTraffic", "organicKeywords", "referringDomains", "aiVisibility", "mentions"]) result[name] = number(v(name), name, name === "aiVisibility" ? 100 : 1e12);
        if (Object.entries(result).every(([name, n]) => name === "date" || n === null)) throw new ImportError("Provide at least one trend metric for each date.");
      } else if (kind === "import_backlinks") {
        const targetUrl = safeUrl(v("targetUrl"), true); const host = new URL(targetUrl).hostname.replace(/^www\./, "").toLowerCase();
        if (host !== targetDomain && !host.endsWith("." + targetDomain)) throw new ImportError("Target URL must belong to the selected domain.");
        const sourceCountry = v("sourceCountry").trim();
        if (sourceCountry.length > 80 || /[\x00-\x1f\x7f]/.test(sourceCountry)) throw new ImportError("Source country must be a country name or code, up to 80 characters.");
        const status = v("status").toLowerCase();
        if (status && !["live", "active", "new", "lost", "missing"].includes(status)) throw new ImportError("Link status must be live, active, new, lost or missing.");
        const nofollow = v("nofollow").toLowerCase();
        if (nofollow && !["true", "false", "1", "0", "yes", "no"].includes(nofollow)) throw new ImportError("Nofollow must be true or false.");
        for (const name of ["firstSeen", "lastSeen"]) if (v(name) && !Number.isFinite(Date.parse(v(name)))) throw new ImportError("First Seen and Last Seen must be valid dates.");
        result = { sourceUrl: safeUrl(v("sourceUrl"), true), targetUrl, anchor: v("anchor"), ...(sourceCountry ? { sourceCountry } : {}), nofollow: nofollow ? ["true", "1", "yes"].includes(nofollow) ? "yes" : "no" : "unknown", status: ["lost", "missing"].includes(status) ? "lost" : status === "new" ? "new" : status ? "live" : "unknown", firstSeen: v("firstSeen"), lastSeen: v("lastSeen") };
      } else {
        if (!v("keyword") || v("keyword").length > 255) throw new ImportError("Keyword must contain between 1 and 255 characters.");
        result = { keyword: v("keyword"), position: position(v("position")) };
        if (kind === "import_maps") {
          result.latitude = number(v("latitude"), "Latitude", 90, -90); result.longitude = number(v("longitude"), "Longitude", 180, -180);
          if (result.latitude === null || result.longitude === null) throw new ImportError("Every grid point needs latitude and longitude.");
        } else {
          result.url = safeUrl(v("url"));
          if (kind === "import_keywords") Object.assign(result, { volume: number(v("volume"), "Search volume", 1e12), difficulty: number(v("difficulty"), "Difficulty", 100), cpc: number(v("cpc"), "CPC", 1e6), intent: v("intent").slice(0, 80), serpFeatures: v("serpFeatures").slice(0, 500) });
        }
      }
      const id = kind === "import_overview" ? String(result.date) : kind === "import_backlinks" ? `${result.sourceUrl}\n${result.targetUrl}` : kind === "import_maps" ? `${String(result.keyword).toLowerCase()}\n${result.latitude}\n${result.longitude}` : String(result.keyword).toLowerCase();
      if (seen.has(id)) throw new ImportError("Duplicate keyword, backlink or grid point. Use one observation per row."); seen.add(id);
      return result;
    } catch (e) { throw new ImportError(`Row ${index + 2}: ${e instanceof Error ? e.message : "Invalid data."}`); }
  });
}
export type ImportedReport = {
  id: string; kind: ImportKind; targetDomain: string; provider: string; countryCode: string; device: string;
  observedDate: string; fetchedAt: string; result: ImportRow[];
};
export function comparable(a: Pick<ImportedReport, "kind" | "provider" | "countryCode" | "device" | "targetDomain">, b: Pick<ImportedReport, "kind" | "provider" | "countryCode" | "device" | "targetDomain">, sameTarget = true) {
  return a.kind === b.kind && a.provider.toLowerCase() === b.provider.toLowerCase() && a.countryCode === b.countryCode && a.device === b.device && (!sameTarget || a.targetDomain === b.targetDomain);
}
/** Missing rows in either upload stay unknown. Only explicit unranked observations count as lost. */
export function comparePositions(current: ImportRow[], previous: ImportRow[]) {
  const old = new Map(previous.map((r) => [String(r.keyword).toLowerCase(), r]));
  return current.map((r) => { const prior = old.get(String(r.keyword).toLowerCase()); const before = typeof prior?.position === "number" ? prior.position : null; const after = typeof r.position === "number" ? r.position : null;
    return { ...r, previousPosition: before, change: before !== null && after !== null ? before - after : null, movement: !prior ? "no baseline" : before === null && after !== null ? "newly ranked" : before !== null && after === null ? "lost ranking" : before === null ? "unranked" : before > after! ? "improved" : before < after! ? "declined" : "unchanged" };
  });
}
export function keywordGap(own: ImportRow[], competitor: ImportRow[]) {
  const mine = new Map(own.map((r) => [String(r.keyword).toLowerCase(), r]));
  return competitor.map((r) => { const row = mine.get(String(r.keyword).toLowerCase()); const a = typeof row?.position === "number" ? row.position : null; const b = typeof r.position === "number" ? r.position : null;
    return { keyword: r.keyword, volume: r.volume, difficulty: r.difficulty, yourPosition: a, competitorPosition: b, competitorUrl: r.url, opportunity: !row ? "absent from your upload" : a === null && b !== null ? "unranked in your upload" : a !== null && b !== null && b < a ? "competitor ahead" : "shared keyword" };
  });
}
