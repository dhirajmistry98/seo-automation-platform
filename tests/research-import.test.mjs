import test from "node:test";
import assert from "node:assert/strict";
import { parseCsv, parseResearchImport, comparePositions, keywordGap, comparable } from "../src/lib/seo/research-import.ts";
import { nextReportAt, parseReportSettings, DEFAULT_REPORT_SETTINGS } from "../src/lib/seo/report-settings.ts";

test("imports accept BOM, quoted delimiters, escaped quotes and multiline cells", () => {
  assert.deepEqual(parseCsv('\uFEFFKeyword;Position;URL\r\n"a; b";2;"https://example.com/"'), [["Keyword", "Position", "URL"], ["a; b", "2", "https://example.com/"]]);
  assert.equal(parseCsv('Keyword,Position\n"say ""hi""\nagain",2')[1][0], 'say "hi"\nagain');
  assert.throws(() => parseCsv('Keyword,Position\n"not closed,2'), /not closed/);
  assert.throws(() => parseCsv('Keyword,Position\na,2,extra'), /same number/);
  assert.throws(() => parseCsv('Keyword,Position\n"a"bad,2'), /Unexpected/);
});
test("imports preserve zero metrics, distinguish unknown from zero, and reject average rankings", () => {
  const [r] = parseResearchImport("import_keywords", 'Keyword,Position,Search Volume,KD,CPC,URL\nseo,,0,0,0,https://example.com/', "example.com");
  assert.equal(r.position, null); assert.equal(r.volume, 0); assert.equal(r.difficulty, 0);
  assert.throws(() => parseResearchImport("import_positions", "Keyword,Position\nseo,2.5", "example.com"), /whole numbers/);
  assert.throws(() => parseResearchImport("import_positions", "Keyword,Position\nseo,0", "example.com"), /between/);
  assert.throws(() => parseResearchImport("import_keywords", "Keyword,URL\nseo,javascript:alert(1)", "example.com"), /HTTP/);
});
test("imports reject duplicate observations and oversized input", () => {
  assert.throws(() => parseResearchImport("import_keywords", "Keyword\nSEO\nseo", "example.com"), /Duplicate/);
  assert.throws(() => parseCsv("Keyword\n" + "x\n".repeat(1001)), /1,000/);
  assert.throws(() => parseCsv("Keyword\n" + "字".repeat(400000)), /1 MB/);
  assert.throws(() => parseCsv("Keyword\n" + "a".repeat(4097)), /4,096/);
});
test("backlinks validate target ownership, URL schemes and link status", () => {
  const r = parseResearchImport("import_backlinks", 'Source URL,Target URL,Anchor,Nofollow,Status\nhttps://other.com/a,https://www.example.com/,"a, b",true,lost', "example.com");
  assert.equal(r[0].nofollow, "yes"); assert.equal(r[0].status, "lost");
  assert.throws(() => parseResearchImport("import_backlinks", "Source URL,Target URL\nhttps://other.com/,https://example.com.evil.com/", "example.com"), /belong/);
  assert.throws(() => parseResearchImport("import_backlinks", "Source URL,Target URL\nhttps://user:pass@other.com/,https://example.com/", "example.com"), /without credentials/);
});
test("Maps imports retain explicit unranked points and reject coordinates outside the earth", () => {
  const r = parseResearchImport("import_maps", "Keyword,Latitude,Longitude,Position\nplumber,19.1,72.8,not ranked", "example.com");
  assert.equal(r[0].position, null); assert.equal(r[0].latitude, 19.1);
  assert.throws(() => parseResearchImport("import_maps", "Keyword,Latitude,Longitude,Position\nplumber,91,20,3", "example.com"), /Latitude/);
});
test("domain history requires real dates and at least one observed metric", () => {
  assert.equal(parseResearchImport("import_overview", "Month,Organic Traffic,Organic Keywords\n2026-01,125,", "example.com")[0].date, "2026-01-01");
  assert.throws(() => parseResearchImport("import_overview", "Date,Organic Traffic\n2026-02-30,1", "example.com"), /Date must/);
  assert.throws(() => parseResearchImport("import_overview", "Date,Organic Traffic\n2026-01-01,", "example.com"), /at least one/);
});
test("ranking comparison does not invent losses from missing sample rows", () => {
  const r = comparePositions([{ keyword: "a", position: 9 }, { keyword: "b", position: null }, { keyword: "new sample", position: 2 }], [{ keyword: "a", position: 3 }, { keyword: "b", position: 4 }, { keyword: "absent", position: 1 }]);
  assert.equal(r[0].change, -6); assert.equal(r[1].movement, "lost ranking"); assert.equal(r[2].movement, "no baseline"); assert.equal(r.length, 3);
  const gap = keywordGap([{ keyword: "a", position: 8 }], [{ keyword: "a", position: 2 }, { keyword: "b", position: 3 }]);
  assert.equal(gap[0].opportunity, "competitor ahead"); assert.equal(gap[1].opportunity, "absent from your upload");
  const a = { kind: "import_positions", provider: "Semrush", countryCode: "IN", device: "desktop", targetDomain: "a.com" };
  assert.equal(comparable(a, { ...a, countryCode: "US" }), false); assert.equal(comparable(a, { ...a, device: "mobile" }), false);
});
test("report schedules handle month ends and settings reject invalid limits", () => {
  assert.equal(nextReportAt("monthly", new Date("2028-01-31T12:00:00Z")).toISOString(), "2028-02-29T12:00:00.000Z");
  assert.equal(nextReportAt("weekly", new Date("2026-12-28T12:00:00Z")).toISOString(), "2027-01-04T12:00:00.000Z");
  assert.equal(nextReportAt("off", new Date()), null);
  assert.equal(parseReportSettings({ ...DEFAULT_REPORT_SETTINGS, brand: "x\nBcc:evil" }), null);
  assert.equal(parseReportSettings({ ...DEFAULT_REPORT_SETTINGS, rankDrop: 0 }), null);
});
