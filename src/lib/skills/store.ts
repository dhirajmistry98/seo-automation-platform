/** The skill library: built-in SEO skills (embedded) plus each user's imported and custom skills (MongoDB). */
import type { Db } from "mongodb";
import { BUILTIN_SKILL_FILES } from "./builtin.generated";
import { buildBundle, isScriptPath, type RawFile, type SkillFile, type Skipped } from "./bundle";
import { parseSkillMd, validSkillName, type SkillMeta } from "./spec";
import type { ImportedSkill } from "./github-import";

export type SkillSource = { type: "builtin" | "github" | "upload" | "custom"; url?: string };
export type Skill = {
  name: string; description: string; license?: string; compatibility?: string; metadata: Record<string, string>; allowedTools: string[];
  body: string; files: SkillFile[]; source: SkillSource; origin: "builtin" | "user"; enabled: boolean; skippedFiles?: Skipped[];
};
export type SkillSummary = Pick<Skill, "name" | "description" | "license" | "origin" | "enabled" | "source"> & { fileCount: number; scripts: string[] };

const COLLECTION = "agent_skills";
const SETTINGS = "agent_settings";
export const MAX_USER_SKILLS = 100;

let builtinCache: Skill[] | null = null;
export function builtinSkills(): Skill[] {
  if (builtinCache) return builtinCache;
  builtinCache = BUILTIN_SKILL_FILES.flatMap((entry) => {
    const files = entry.files.map((file) => ({ ...file })) as SkillFile[];
    const parsed = parseSkillMd(files.find((file) => file.path === "SKILL.md")?.content ?? "", entry.name);
    if (!parsed.ok) throw new Error(`Built-in skill ${entry.name} is invalid: ${parsed.errors.join(" ")}`);
    return [{ ...parsed.meta, body: parsed.body, files, source: { type: "builtin" as const }, origin: "builtin" as const, enabled: true }];
  });
  return builtinCache;
}

export const BUILTIN_NAMES = () => new Set(builtinSkills().map((skill) => skill.name));

const summarize = (skill: Skill): SkillSummary => ({ name: skill.name, description: skill.description, license: skill.license, origin: skill.origin, enabled: skill.enabled, source: skill.source, fileCount: skill.files.length, scripts: skill.files.filter((file) => isScriptPath(file.path)).map((file) => file.path) });

async function disabledSet(db: Db, userId: string) {
  const doc = await db.collection(SETTINGS).findOne({ userId });
  return new Set<string>(Array.isArray(doc?.disabledSkills) ? doc.disabledSkills.filter((item: unknown): item is string => typeof item === "string") : []);
}

export async function ensureSkillIndexes(db: Db) {
  await Promise.all([
    db.collection(COLLECTION).createIndex({ ownerId: 1, name: 1 }, { unique: true, name: "agent_skills_owner_name" }),
    db.collection(SETTINGS).createIndex({ userId: 1 }, { unique: true, name: "agent_settings_user" }),
  ]);
}

async function userSkills(db: Db, userId: string, withFiles: boolean): Promise<Skill[]> {
  const rows = await db.collection(COLLECTION).find({ ownerId: userId }, withFiles ? {} : { projection: { "files.content": 0 } }).limit(MAX_USER_SKILLS).toArray();
  return rows.map((row) => ({ name: row.name, description: row.description, license: row.license, compatibility: row.compatibility, metadata: row.metadata ?? {}, allowedTools: row.allowedTools ?? [], body: row.body ?? "", files: row.files ?? [], source: row.source ?? { type: "custom" }, origin: "user" as const, enabled: true, skippedFiles: row.skippedFiles }));
}

export async function listSkills(db: Db, userId: string): Promise<SkillSummary[]> {
  const [disabled, mine] = await Promise.all([disabledSet(db, userId), userSkills(db, userId, false)]);
  return [...builtinSkills(), ...mine].map((skill) => summarize({ ...skill, enabled: !disabled.has(skill.name) })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function enabledSkills(db: Db, userId: string): Promise<Skill[]> {
  const [disabled, mine] = await Promise.all([disabledSet(db, userId), userSkills(db, userId, true)]);
  return [...builtinSkills(), ...mine].filter((skill) => !disabled.has(skill.name));
}

export async function getSkill(db: Db, userId: string, name: string): Promise<Skill | null> {
  if (!validSkillName(name)) return null;
  const builtin = builtinSkills().find((skill) => skill.name === name);
  if (builtin) return builtin;
  const [row] = (await userSkills(db, userId, true)).filter((skill) => skill.name === name);
  return row ?? null;
}

export async function saveSkillFromFiles(db: Db, userId: string, rawFiles: RawFile[], source: SkillSource): Promise<{ ok: true; name: string; skipped: Skipped[] } | { ok: false; errors: string[] }> {
  const bundle = buildBundle(rawFiles);
  if (bundle.error) return { ok: false, errors: [bundle.error] };
  const parsed = parseSkillMd(bundle.files.find((file) => file.path === "SKILL.md")!.content);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  return store(db, userId, { meta: parsed.meta, body: parsed.body, files: bundle.files, license: parsed.meta.license ?? "unspecified", skippedFiles: bundle.skipped, sourcePath: "" }, source);
}

async function store(db: Db, userId: string, skill: ImportedSkill, source: SkillSource): Promise<{ ok: true; name: string; skipped: Skipped[] } | { ok: false; errors: string[] }> {
  const { meta } = skill;
  if (BUILTIN_NAMES().has(meta.name)) return { ok: false, errors: [`"${meta.name}" is a built-in skill name. Choose another name.`] };
  const mine = db.collection(COLLECTION);
  if (!(await mine.findOne({ ownerId: userId, name: meta.name })) && (await mine.countDocuments({ ownerId: userId })) >= MAX_USER_SKILLS) return { ok: false, errors: [`You can keep up to ${MAX_USER_SKILLS} skills.`] };
  const now = new Date();
  const { name, description, compatibility, metadata, allowedTools } = meta as SkillMeta;
  await mine.updateOne({ ownerId: userId, name }, { $set: { description, license: skill.license, compatibility, metadata, allowedTools, body: skill.body, files: skill.files, skippedFiles: skill.skippedFiles, source, updatedAt: now }, $setOnInsert: { ownerId: userId, name, createdAt: now } }, { upsert: true });
  return { ok: true, name, skipped: skill.skippedFiles };
}

export async function saveImportedSkills(db: Db, userId: string, items: ImportedSkill[], sourceUrl: string) {
  const results: { name: string; ok: boolean; errors?: string[] }[] = [];
  for (const item of items) {
    const res = await store(db, userId, item, { type: "github", url: sourceUrl });
    results.push(res.ok ? { name: res.name, ok: true } : { name: item.meta.name, ok: false, errors: res.errors });
  }
  return results;
}

export async function deleteSkill(db: Db, userId: string, name: string) {
  return (await db.collection(COLLECTION).deleteOne({ ownerId: userId, name })).deletedCount > 0;
}

export async function setSkillEnabled(db: Db, userId: string, name: string, enabled: boolean) {
  if (!validSkillName(name)) return;
  const now = new Date();
  if (enabled) await db.collection(SETTINGS).updateOne({ userId }, { $pull: { disabledSkills: name } as never, $set: { updatedAt: now } }, { upsert: true });
  else await db.collection(SETTINGS).updateOne({ userId }, { $addToSet: { disabledSkills: name }, $set: { updatedAt: now } }, { upsert: true });
}

/** What the model sees up front: just name and description (progressive disclosure). */
export function skillCatalogPrompt(skills: Pick<Skill, "name" | "description">[]) {
  return skills.map((skill) => `- ${skill.name}: ${skill.description}`).join("\n");
}
