import { NextResponse } from "next/server";
import { guard, fail, noStore } from "@/lib/agent/http";
import { importFromGithub } from "@/lib/skills/github-import";
import { ensureSkillIndexes, listSkills, saveImportedSkills, saveSkillFromFiles } from "@/lib/skills/store";
import { readJsonLimited } from "@/lib/security/request";

export const maxDuration = 120;

export async function GET(request: Request) {
  const g = await guard(request, "skills");
  if ("response" in g) return g.response;
  return NextResponse.json({ skills: await listSkills(g.db, g.userId) }, { headers: noStore });
}

/** Import from GitHub ({ url }) or create/upload a skill from files ({ files: [{ path, content }] }). */
export async function POST(request: Request) {
  const g = await guard(request, "skills-write", 10);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ url?: unknown; files?: unknown }>(request, 5_000_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  await ensureSkillIndexes(g.db).catch(() => undefined);
  if (typeof parsed.value.url === "string") {
    try {
      const found = await importFromGithub(parsed.value.url);
      const saved = await saveImportedSkills(g.db, g.userId, found.imported, parsed.value.url);
      return NextResponse.json({ imported: saved.filter((r) => r.ok).map((r) => r.name), failed: saved.filter((r) => !r.ok), rejected: found.rejected }, { headers: noStore });
    } catch (error) { return fail(error instanceof Error ? error.message.slice(0, 300) : "The import failed.", 400); }
  }
  const files = Array.isArray(parsed.value.files) ? parsed.value.files : null;
  if (!files || files.length > 200) return fail("Pass a GitHub url or a list of files.");
  const raw = files.flatMap((f) => (f && typeof f.path === "string" && typeof f.content === "string" ? [{ path: f.path, data: new TextEncoder().encode(f.content) }] : []));
  const out = await saveSkillFromFiles(g.db, g.userId, raw, { type: "upload" });
  return out.ok ? NextResponse.json({ saved: out.name, skipped: out.skipped }, { headers: noStore }) : fail(out.errors.join(" "), 400);
}
