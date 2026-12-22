import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { startDb } from "./harness.mjs";
import { parseSkillMd } from "../../src/lib/skills/spec.ts";
import { buildBundle, safeRelativePath } from "../../src/lib/skills/bundle.ts";
import { builtinSkills, listSkills, getSkill, saveSkillFromFiles, deleteSkill, setSkillEnabled, enabledSkills } from "../../src/lib/skills/store.ts";
import { skillsFromArchive, parseGithubUrl, importFromGithub, detectLicense } from "../../src/lib/skills/github-import.ts";
import { rankSkills } from "../../src/lib/skills/select.ts";
import { saveImportedSkills } from "../../src/lib/skills/store.ts";

let env;
before(async () => { env = await startDb(); });
after(async () => { await env.stop(); });

const text = (s) => strToU8(s);
const skillMd = (name, extra = "") => `---\nname: ${name}\ndescription: Does ${name} things. Use when asked about ${name}.\n${extra}---\n\n# ${name}\nBody.\n`;
const APACHE = "                                 Apache License\n                           Version 2.0, January 2004\n";

test("spec: valid skill parses, invalid names and missing fields are rejected", () => {
  assert.equal(parseSkillMd(skillMd("pdf-tools", "license: MIT\nallowed-tools: Bash(git:*) Read\nmetadata:\n  version: 2\n"), "pdf-tools").ok, true);
  const parsed = parseSkillMd(skillMd("pdf-tools", "allowed-tools: Bash(git:*) Read\nmetadata:\n  version: 2\n"));
  assert.deepEqual(parsed.meta.allowedTools, ["Bash(git:*)", "Read"]);
  assert.equal(parsed.meta.metadata.version, "2");
  for (const bad of ["PDF", "-a", "a-", "a--b", "a".repeat(65), "a b"]) assert.equal(parseSkillMd(skillMd(bad)).ok, false, bad);
  assert.equal(parseSkillMd(skillMd("a"), "b").ok, false, "name must match directory");
  assert.equal(parseSkillMd("no frontmatter").ok, false);
  assert.equal(parseSkillMd("---\nname: x\n---\n").ok, false, "description is required");
  assert.equal(parseSkillMd(`---\nname: x\ndescription: ${"d".repeat(1025)}\n---\n`).ok, false);
});

test("bundle: unsafe paths are refused and size limits enforced", () => {
  for (const bad of ["../x", "/etc/passwd", "a/../../b", "a\\b", "C:/x", "", "a\0b"]) assert.equal(safeRelativePath(bad), null, JSON.stringify(bad));
  assert.equal(safeRelativePath("./scripts/a.py"), "scripts/a.py");
  const files = [{ path: "SKILL.md", data: text(skillMd("x")) }, { path: "../evil.sh", data: text("x") }, { path: "big.bin", data: new Uint8Array(1_000_001) }, { path: "a.bin", data: new Uint8Array([0, 1, 2]) }];
  const bundle = buildBundle(files);
  assert.deepEqual(bundle.skipped.map((s) => s.reason).sort(), ["larger than 1000000 bytes", "unsafe path"]);
  assert.equal(bundle.files.find((f) => f.path === "a.bin").encoding, "base64");
  assert.ok(buildBundle([{ path: "x.md", data: text("x") }]).error);
});

test("built-in SEO skills: all fourteen are valid and cover every required topic", () => {
  const names = builtinSkills().map((s) => s.name);
  assert.equal(names.length, 14);
  for (const need of ["technical-seo", "on-page-seo", "off-page-seo", "keyword-research-tracking", "competitor-analysis", "content-optimization", "local-seo", "geo-aeo-llmo", "ai-search-visibility", "backlinks-internal-linking", "schema-markup", "indexing-crawling", "website-performance", "seo-reporting-strategy"]) assert.ok(names.includes(need), need);
});

test("selection: ranks the right skills for a task and several can match", () => {
  const skills = builtinSkills();
  assert.equal(rankSkills(skills, "fix my schema markup and JSON-LD for FAQ", 3)[0].name, "schema-markup");
  assert.equal(rankSkills(skills, "my page is not indexed by google, crawl problems", 3)[0].name, "indexing-crawling");
  assert.ok(rankSkills(skills, "local business reviews and keyword rankings", 5).length >= 2);
  assert.deepEqual(rankSkills(skills, "zzzz qqqq", 3), []);
});

test("store: custom skill CRUD, per-user isolation, built-in name protection, enable/disable", async () => {
  const mk = (name) => [{ path: "SKILL.md", data: text(skillMd(name)) }, { path: "scripts/run.py", data: text("print(1)") }];
  assert.equal((await saveSkillFromFiles(env.db, "u1", mk("my-skill"), { type: "custom" })).ok, true);
  assert.equal((await saveSkillFromFiles(env.db, "u1", mk("technical-seo"), { type: "custom" })).ok, false);
  const mine = (await listSkills(env.db, "u1")).find((s) => s.name === "my-skill");
  assert.deepEqual(mine.scripts, ["scripts/run.py"]);
  assert.equal(await getSkill(env.db, "u2", "my-skill"), null, "another user cannot read it");
  assert.equal((await listSkills(env.db, "u2")).some((s) => s.name === "my-skill"), false);
  await setSkillEnabled(env.db, "u1", "my-skill", false);
  assert.equal((await enabledSkills(env.db, "u1")).some((s) => s.name === "my-skill"), false);
  await setSkillEnabled(env.db, "u1", "my-skill", true);
  assert.equal((await enabledSkills(env.db, "u1")).some((s) => s.name === "my-skill"), true);
  assert.equal(await deleteSkill(env.db, "u2", "my-skill"), false);
  assert.equal(await deleteSkill(env.db, "u1", "my-skill"), true);
});

test("github import: parses URLs, rejects other hosts, detects licences", () => {
  assert.deepEqual(parseGithubUrl("https://github.com/anthropics/skills"), { owner: "anthropics", repo: "skills", ref: "HEAD", path: "" });
  assert.deepEqual(parseGithubUrl("https://github.com/anthropics/skills/tree/main/skills/pdf"), { owner: "anthropics", repo: "skills", ref: "main", path: "skills/pdf" });
  for (const bad of ["http://github.com/a/b", "https://evil.com/a/b", "https://github.com.evil.com/a/b", "https://user@github.com/a/b", "https://github.com/a", "https://github.com/a/b/blob/main/x", "https://github.com:8443/a/b", "javascript:alert(1)"]) assert.equal(parseGithubUrl(bad), null, bad);
  assert.equal(detectLicense(undefined, APACHE), "Apache-2.0");
  assert.equal(detectLicense("MIT", undefined), "MIT");
  assert.equal(detectLicense("Proprietary. LICENSE.txt has complete terms", "All rights reserved"), null);
});

test("github import: extracts every skill with scripts, references and assets; blocks unlicensed, invalid and zip-slip content", async () => {
  const archive = zipSync({
    "repo-main/skills/good/SKILL.md": text(skillMd("good", "license: Apache-2.0\n")),
    "repo-main/skills/good/scripts/a.py": text("print('hi')"),
    "repo-main/skills/good/references/r.md": text("ref"),
    "repo-main/skills/good/assets/logo.bin": new Uint8Array([0, 255, 1]),
    "repo-main/skills/good/LICENSE.txt": text(APACHE),
    "repo-main/skills/proprietary/SKILL.md": text(skillMd("proprietary", "license: Proprietary\n")),
    "repo-main/skills/bad-name/SKILL.md": text(skillMd("other-name", "license: MIT\n")),
    "repo-main/skills/evil/SKILL.md": text(skillMd("evil", "license: MIT\n")),
    "repo-main/skills/evil/../../outside.txt": text("zip slip"),
    "repo-main/README.md": text("x"),
  });
  const result = skillsFromArchive(archive, { path: "" });
  assert.deepEqual(result.imported.map((s) => s.meta.name).sort(), ["evil", "good"]);
  const good = result.imported.find((s) => s.meta.name === "good");
  assert.deepEqual(good.files.map((f) => f.path).sort(), ["LICENSE.txt", "SKILL.md", "assets/logo.bin", "references/r.md", "scripts/a.py"]);
  assert.equal(good.license, "Apache-2.0");
  assert.ok(!result.imported.find((s) => s.meta.name === "evil").files.some((f) => f.path.includes("outside")));
  assert.equal(result.rejected.length, 2);
  const saved = await saveImportedSkills(env.db, "u3", result.imported, "https://github.com/x/y");
  assert.ok(saved.every((r) => r.ok));
  assert.equal((await getSkill(env.db, "u3", "good")).files.length, 5);
});

test("github import: downloads over an injected fetch and refuses redirects/oversize", async () => {
  const archive = zipSync({ "r-main/skills/s1/SKILL.md": text(skillMd("s1", "license: MIT\n")) });
  const seen = [];
  const fetchOk = async (url) => { seen.push(String(url)); return new Response(archive, { status: 200 }); };
  const result = await importFromGithub("https://github.com/o/r", fetchOk);
  assert.equal(result.imported.length, 1);
  assert.match(seen[0], /^https:\/\/codeload\.github\.com\/o\/r\/zip\/HEAD$/);
  await assert.rejects(importFromGithub("https://github.com/o/r", async () => new Response("no", { status: 404 })), /404/);
  await assert.rejects(importFromGithub("https://example.com/o/r", fetchOk), /public https:\/\/github.com/);
});

test("github import: a skill with many binary assets (fonts) still imports because SKILL.md and the licence are taken first", () => {
  const entries = { "r-main/skills/art/LICENSE.txt": text(APACHE) };
  for (let i = 0; i < 250; i += 1) entries[`r-main/skills/art/fonts/font-${String(i).padStart(3, "0")}.ttf`] = new Uint8Array([0, i % 256, 255, 1]);
  entries["r-main/skills/art/SKILL.md"] = text(skillMd("art", "license: Apache-2.0\n"));
  const result = skillsFromArchive(zipSync(entries), { path: "" });
  assert.deepEqual(result.rejected, []);
  const art = result.imported.find((s) => s.meta.name === "art");
  assert.ok(art.files.some((f) => f.path === "SKILL.md") && art.files.some((f) => f.path === "LICENSE.txt"));
  assert.ok(art.skippedFiles.length > 0 && art.skippedFiles.every((f) => f.path.startsWith("fonts/")));
});
