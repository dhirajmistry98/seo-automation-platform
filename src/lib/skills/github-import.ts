/** Imports Agent Skills from a public GitHub repository archive. Only github.com sources are fetched. */
import { unzipSync } from "fflate";
import { buildBundle, type RawFile, type SkillFile, type Skipped } from "./bundle";
import { parseSkillMd, type SkillMeta } from "./spec";

const MAX_ARCHIVE_BYTES = 60_000_000;
const MAX_ENTRIES = 5000;
const PERMISSIVE = ["Apache-2.0", "MIT", "BSD-2-Clause", "BSD-3-Clause", "ISC", "CC0-1.0", "Unlicense", "0BSD"];

export type GithubSource = { owner: string; repo: string; ref: string; path: string };

export function parseGithubUrl(input: string): GithubSource | null {
  let url: URL;
  try { url = new URL(input.trim()); } catch { return null; }
  if (url.protocol !== "https:" || url.hostname !== "github.com" || url.username || url.password || url.port) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const [owner, repoRaw, kind, ref, ...rest] = parts;
  const repo = repoRaw.replace(/\.git$/, "");
  if (!/^[A-Za-z0-9-_.]{1,100}$/.test(owner) || !/^[A-Za-z0-9-_.]{1,100}$/.test(repo)) return null;
  if (kind && kind !== "tree") return null;
  const path = rest.join("/");
  if (path.includes("..") || (ref && !/^[A-Za-z0-9._\-/]{1,100}$/.test(ref))) return null;
  return { owner, repo, ref: ref || "HEAD", path };
}

/** Recognises permissive licences from an SPDX id or the text of a LICENSE file. */
export function detectLicense(frontmatter: string | undefined, licenseText: string | undefined): string | null {
  const id = frontmatter?.trim();
  const byId = PERMISSIVE.find((item) => item.toLowerCase() === id?.toLowerCase());
  if (byId) return byId;
  const text = licenseText ?? "";
  if (/Apache License\s+Version 2\.0/i.test(text)) return "Apache-2.0";
  if (/Permission is hereby granted, free of charge/i.test(text) && /THE SOFTWARE IS PROVIDED "AS IS"/i.test(text)) return "MIT";
  if (/Redistribution and use in source and binary forms/i.test(text)) return /Neither the name/i.test(text) ? "BSD-3-Clause" : "BSD-2-Clause";
  return null;
}

export type ImportedSkill = { meta: SkillMeta; body: string; files: SkillFile[]; license: string; skippedFiles: Skipped[]; sourcePath: string };
export type ImportResult = { imported: ImportedSkill[]; rejected: { path: string; reasons: string[] }[]; commit?: string };

export async function downloadArchive(source: GithubSource, fetchImpl: typeof fetch = fetch): Promise<Uint8Array> {
  const response = await fetchImpl(`https://codeload.github.com/${source.owner}/${source.repo}/zip/${source.ref === "HEAD" ? "HEAD" : `refs/heads/${source.ref}`}`, { redirect: "error", signal: AbortSignal.timeout(60_000), headers: { "User-Agent": "seo-studio-skill-import" } });
  if (!response.ok) throw new Error(`GitHub returned ${response.status} for that repository.`);
  const length = Number(response.headers.get("content-length") || 0);
  if (length > MAX_ARCHIVE_BYTES) throw new Error("The repository archive is too large to import.");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("GitHub returned an empty archive.");
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_ARCHIVE_BYTES) { await reader.cancel(); throw new Error("The repository archive is too large to import."); }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Extracts every skill directory (one containing SKILL.md) from a zip archive, with zip-bomb and path guards. */
export function skillsFromArchive(archive: Uint8Array, source: Pick<GithubSource, "path">): ImportResult {
  let entryCount = 0;
  const wanted = (file: { name: string; originalSize: number }) => {
    entryCount += 1;
    if (entryCount > MAX_ENTRIES || file.name.endsWith("/") || file.originalSize > 1_000_000) return false;
    return true;
  };
  const unzipped = unzipSync(archive, { filter: wanted });
  if (entryCount > MAX_ENTRIES) throw new Error("The archive has too many files.");
  const prefixLength = Object.keys(unzipped)[0]?.indexOf("/") ?? -1;
  const files = new Map<string, Uint8Array>();
  for (const [name, data] of Object.entries(unzipped)) {
    const relative = name.slice(prefixLength + 1);
    if (relative && !relative.split("/").includes("..")) files.set(relative, data);
  }
  const base = source.path.replace(/^\/|\/$/g, "");
  const dirs = [...files.keys()].filter((path) => /(^|\/)SKILL\.md$/.test(path)).map((path) => path.slice(0, -"SKILL.md".length).replace(/\/$/, "")).filter((dir) => !base || dir === base || dir.startsWith(`${base}/`));
  const imported: ImportedSkill[] = [];
  const rejected: ImportResult["rejected"] = [];
  for (const dir of dirs) {
    const prefix = dir ? `${dir}/` : "";
    const nested = dirs.filter((other) => other !== dir && other.startsWith(prefix));
    const raw: RawFile[] = [...files.entries()].filter(([path]) => path.startsWith(prefix) && !nested.some((other) => path.startsWith(`${other}/`))).map(([path, data]) => ({ path: path.slice(prefix.length), data }));
    const label = dir || "(repository root)";
    const bundle = buildBundle(raw);
    if (bundle.error) { rejected.push({ path: label, reasons: [bundle.error] }); continue; }
    const skillFile = bundle.files.find((file) => file.path === "SKILL.md")!;
    const parsed = parseSkillMd(skillFile.content, dir ? dir.split("/").pop() : undefined, { shortenLongDescription: true });
    if (!parsed.ok) { rejected.push({ path: label, reasons: parsed.errors }); continue; }
    const licenseFile = bundle.files.find((file) => /^licen[sc]e(\.\w+)?$/i.test(file.path));
    const license = detectLicense(parsed.meta.license, licenseFile?.content);
    if (!license) { rejected.push({ path: label, reasons: ["No recognised permissive licence (Apache-2.0, MIT, BSD, ISC, CC0). It was not imported."] }); continue; }
    imported.push({ meta: parsed.meta, body: parsed.body, files: bundle.files, license, skippedFiles: bundle.skipped, sourcePath: dir });
  }
  return { imported, rejected };
}

export async function importFromGithub(url: string, fetchImpl: typeof fetch = fetch): Promise<ImportResult> {
  const source = parseGithubUrl(url);
  if (!source) throw new Error("Use a public https://github.com/owner/repo URL (optionally /tree/branch/path).");
  return skillsFromArchive(await downloadArchive(source, fetchImpl), source);
}
