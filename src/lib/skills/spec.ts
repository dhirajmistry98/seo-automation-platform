/** SKILL.md parsing and validation following https://agentskills.io/specification. */
import * as yaml from "js-yaml";

export type SkillMeta = {
  name: string;
  description: string;
  license?: string;
  compatibility?: string;
  metadata: Record<string, string>;
  allowedTools: string[];
};

export const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validSkillName(name: unknown): name is string {
  return typeof name === "string" && name.length >= 1 && name.length <= 64 && NAME_PATTERN.test(name);
}

export type ParsedSkill = { ok: true; meta: SkillMeta; body: string } | { ok: false; errors: string[] };

/** Splits the YAML frontmatter from the Markdown body and checks every field the specification constrains. */
export function parseSkillMd(text: string, directoryName?: string, options: { shortenLongDescription?: boolean } = {}): ParsedSkill {
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(text);
  if (!match) return { ok: false, errors: ["SKILL.md must start with YAML frontmatter between --- lines."] };
  let data: unknown;
  try { data = yaml.load(match[1], { schema: yaml.CORE_SCHEMA }); } catch (error) { return { ok: false, errors: [`Frontmatter is not valid YAML: ${error instanceof Error ? error.message.split("\n")[0] : "parse error"}`] }; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, errors: ["Frontmatter must be a YAML mapping."] };
  const fm = data as Record<string, unknown>;
  const errors: string[] = [];
  const name = fm.name;
  if (!validSkillName(name)) errors.push("name must be 1-64 characters: lowercase letters, numbers and single hyphens, not starting or ending with a hyphen.");
  else if (directoryName && name !== directoryName) errors.push(`name "${name}" must match its directory "${directoryName}".`);
  let description = typeof fm.description === "string" ? fm.description.trim() : "";
  // Some published skills exceed the 1024-character limit; imports shorten the text rather than drop the skill.
  if (options.shortenLongDescription && description.length > 1024) description = `${description.slice(0, 1021).trimEnd()}...`;
  if (!description || description.length > 1024) errors.push("description is required and must be at most 1024 characters.");
  const compatibility = fm.compatibility;
  if (compatibility !== undefined && (typeof compatibility !== "string" || compatibility.length < 1 || compatibility.length > 500)) errors.push("compatibility must be 1-500 characters.");
  const license = fm.license;
  if (license !== undefined && typeof license !== "string") errors.push("license must be text.");
  const metadata: Record<string, string> = {};
  if (fm.metadata !== undefined) {
    if (!fm.metadata || typeof fm.metadata !== "object" || Array.isArray(fm.metadata)) errors.push("metadata must be a mapping of text values.");
    else for (const [key, value] of Object.entries(fm.metadata)) metadata[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  const rawTools = fm["allowed-tools"];
  if (rawTools !== undefined && typeof rawTools !== "string" && !Array.isArray(rawTools)) errors.push("allowed-tools must be a space-separated list.");
  const allowedTools = typeof rawTools === "string" ? rawTools.split(/\s+/).filter(Boolean) : Array.isArray(rawTools) ? rawTools.filter((item): item is string => typeof item === "string") : [];
  if (errors.length) return { ok: false, errors };
  return { ok: true, meta: { name: name as string, description, license: license as string | undefined, compatibility: compatibility as string | undefined, metadata, allowedTools }, body: match[2].trim() };
}
