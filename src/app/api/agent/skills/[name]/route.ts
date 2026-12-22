import { NextResponse } from "next/server";
import { guard, fail, noStore } from "@/lib/agent/http";
import { deleteSkill, getSkill, setSkillEnabled } from "@/lib/skills/store";
import { readJsonLimited } from "@/lib/security/request";

export async function GET(request: Request, context: { params: Promise<{ name: string }> }) {
  const g = await guard(request, "skills");
  if ("response" in g) return g.response;
  const skill = await getSkill(g.db, g.userId, (await context.params).name);
  if (!skill) return fail("Skill not found.", 404);
  return NextResponse.json({ skill: { ...skill, files: skill.files.map((f) => ({ path: f.path, size: f.size, encoding: f.encoding })) } }, { headers: noStore });
}

export async function PATCH(request: Request, context: { params: Promise<{ name: string }> }) {
  const g = await guard(request, "skills-write", 30);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ enabled?: unknown }>(request, 1_000);
  if (!parsed.ok || typeof parsed.value.enabled !== "boolean") return fail("Pass enabled true or false.");
  const name = (await context.params).name;
  if (!(await getSkill(g.db, g.userId, name))) return fail("Skill not found.", 404);
  await setSkillEnabled(g.db, g.userId, name, parsed.value.enabled);
  return NextResponse.json({ name, enabled: parsed.value.enabled }, { headers: noStore });
}

export async function DELETE(request: Request, context: { params: Promise<{ name: string }> }) {
  const g = await guard(request, "skills-write", 30);
  if ("response" in g) return g.response;
  const removed = await deleteSkill(g.db, g.userId, (await context.params).name);
  return removed ? NextResponse.json({ deleted: true }, { headers: noStore }) : fail("Only your own imported or custom skills can be deleted.", 404);
}
