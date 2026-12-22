/** Turns raw files into a stored skill bundle: safe paths, size limits, text or base64 content. */
import { createHash } from "node:crypto";

export const BUNDLE_LIMITS = { files: 200, fileBytes: 1_000_000, totalBytes: 4_000_000 } as const;

export type SkillFile = { path: string; size: number; encoding: "utf8" | "base64"; content: string; sha256: string };
export type RawFile = { path: string; data: Uint8Array };
export type Skipped = { path: string; reason: string };

/** Returns a clean relative path, or null when it could escape the skill directory. */
export function safeRelativePath(input: string): string | null {
  if (!input || input.length > 200 || input.includes("\0") || input.includes("\\") || input.startsWith("/") || /^[a-zA-Z]:/.test(input)) return null;
  const parts = input.split("/").filter((part) => part && part !== ".");
  if (!parts.length || parts.some((part) => part === ".." || part.length > 120)) return null;
  return parts.join("/");
}

function asText(data: Uint8Array): string | null {
  if (data.includes(0)) return null;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(data); } catch { return null; }
}

export function buildBundle(files: RawFile[]): { files: SkillFile[]; skipped: Skipped[]; error?: string } {
  const out: SkillFile[] = [];
  const skipped: Skipped[] = [];
  const seen = new Set<string>();
  let total = 0;
  // SKILL.md and the licence come first, then text files, so large binary assets (fonts, images) cannot crowd them out of the limits.
  const rank = (file: RawFile) => (file.path === "SKILL.md" ? 0 : /^licen[sc]e(\.\w+)?$/i.test(file.path) ? 1 : asText(file.data) === null ? 3 : 2);
  const ordered = [...files].sort((a, b) => rank(a) - rank(b));
  for (const raw of ordered) {
    const path = safeRelativePath(raw.path);
    if (!path) { skipped.push({ path: raw.path.slice(0, 200), reason: "unsafe path" }); continue; }
    if (seen.has(path)) { skipped.push({ path, reason: "duplicate path" }); continue; }
    if (raw.data.byteLength > BUNDLE_LIMITS.fileBytes) { skipped.push({ path, reason: `larger than ${BUNDLE_LIMITS.fileBytes} bytes` }); continue; }
    if (out.length >= BUNDLE_LIMITS.files) { skipped.push({ path, reason: `more than ${BUNDLE_LIMITS.files} files` }); continue; }
    if (total + raw.data.byteLength > BUNDLE_LIMITS.totalBytes) { skipped.push({ path, reason: "bundle size limit reached" }); continue; }
    seen.add(path);
    total += raw.data.byteLength;
    const text = asText(raw.data);
    out.push({ path, size: raw.data.byteLength, encoding: text === null ? "base64" : "utf8", content: text ?? Buffer.from(raw.data).toString("base64"), sha256: createHash("sha256").update(raw.data).digest("hex") });
  }
  if (!out.some((file) => file.path === "SKILL.md")) return { files: out, skipped, error: "The bundle has no SKILL.md at its root." };
  return { files: out, skipped };
}

export function fileBytes(file: SkillFile): Buffer {
  return file.encoding === "utf8" ? Buffer.from(file.content, "utf8") : Buffer.from(file.content, "base64");
}

export const isScriptPath = (path: string) => /^scripts\/.+\.(py|js|mjs|sh|ts)$/i.test(path);
