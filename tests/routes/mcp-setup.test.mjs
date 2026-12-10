import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { CHATGPT_PLUGINS_URL, MCP_PROMPTS, MCP_TOOL_SUMMARY, PLUGIN_SKILLS, AGENT_COMMANDS, CHECK_PROMPT, PLUGIN_REPO, claudeAddLink, setupPrompt, updatePrompt } from "../../src/lib/mcp/setup.ts";
import mcpRoute from "../../src/app/api/mcp/route.ts";
import { ALL_WRITE_TOOLS, CONFIRMATION_TOOLS } from "../../src/lib/mcp/catalog.ts";

test("mcp page: every listed tool exists on the server and every server tool is listed", () => {
  const real = mcpRoute.TOOLS.map((tool) => tool.name).sort();
  assert.equal(real.length, 57);
  assert.equal(new Set(real).size, real.length);
  assert.deepEqual(MCP_TOOL_SUMMARY.map(([name]) => name).sort(), real);
});

test("mcp page: prompts only name tools that exist", () => {
  const tools = new Set(MCP_TOOL_SUMMARY.map(([name]) => name));
  for (const prompt of MCP_PROMPTS) {
    const used = prompt.text("example.com").match(/\b(?:get|run|list|suggest|discover)_[a-z_]+/g) ?? [];
    for (const name of used) assert.ok(tools.has(name), `${prompt.name} uses unknown tool ${name}`);
  }
});

test("mcp tools declare public titles and the competitor report write", () => {
  for (const tool of mcpRoute.TOOLS) {
    assert.ok(tool.title, `${tool.name} needs a title`);
    assert.equal(tool.annotations.title, tool.title);
    assert.equal(tool.annotations.destructiveHint, false);
    assert.equal(tool.annotations.readOnlyHint, !ALL_WRITE_TOOLS.has(tool.name));
    if (CONFIRMATION_TOOLS.has(tool.name)) assert.ok(tool.inputSchema.properties.confirmed, `${tool.name} must require explicit confirmation`);
  }
});

test("mcp page: the Claude link carries the name and the encoded address", () => {
  const link = new URL(claudeAddLink("https://example.com/api/mcp"));
  assert.equal(link.origin + link.pathname, "https://claude.ai/customize/connectors");
  assert.equal(link.searchParams.get("modal"), "add-custom-connector");
  assert.equal(link.searchParams.get("connectorUrl"), "https://example.com/api/mcp");
  const prompt = setupPrompt("https://example.com/api/mcp");
  assert.match(prompt, /never in chat/);
  assert.match(prompt, /claude mcp add --transport http --scope user seo-studio https:\/\/example\.com\/api\/mcp/);
  assert.equal(CHATGPT_PLUGINS_URL, "https://chatgpt.com/plugins");
  assert.match(prompt, /https:\/\/chatgpt\.com\/plugins/);
  assert.match(prompt, /Add custom MCP server/);
  assert.match(setupPrompt("https://example.com/api/mcp", { chatgpt: "https://chatgpt.com/plugins/x" }), /plugins\/x/);
});

const plugin = new URL("../../plugins/seo-studio/", import.meta.url);

test("plugin: the skill list matches the folders, and each skill has a zip", () => {
  const folders = readdirSync(new URL("skills/", plugin)).sort();
  assert.equal(PLUGIN_SKILLS.length, 12);
  for (const [name] of PLUGIN_SKILLS) assert.ok(folders.includes(name), `${name} skill folder missing`);
  for (const [name] of PLUGIN_SKILLS) assert.ok(existsSync(new URL(`../../public/downloads/skills/${name}.zip`, import.meta.url)), `${name}.zip missing: run npm run build:plugins`);
  assert.ok(existsSync(new URL("../../public/downloads/seo-studio-plugin.zip", import.meta.url)));
});

test("plugin: skills document the real tools and never the removed OpenSEO catalog", () => {
  const reference = readFileSync(new URL("skills/seo-audit/references/seo-studio-tools.md", plugin), "utf8");
  for (const [name] of MCP_TOOL_SUMMARY) assert.ok(reference.includes(`\`${name}\``), `${name} missing from the plugin tool list`);
  for (const skill of PLUGIN_SKILLS) {
    const text = readFileSync(new URL(`skills/${skill[0]}/SKILL.md`, plugin), "utf8");
    assert.doesNotMatch(text, /no SEO Studio API or MCP endpoint has been verified/);
  }
  assert.equal(JSON.parse(readFileSync(new URL(".mcp.json", plugin), "utf8")).mcpServers["seo-studio"].url, "https://seostudio.vercel.app/api/mcp");
});

test("distribution files: submission file, marketplaces and Cursor manifest match the real tools and plugin", () => {
  const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
  const submission = read("deploy/chatgpt-app-submission.json");
  assert.deepEqual(Object.keys(submission.tools).sort(), MCP_TOOL_SUMMARY.map(([name]) => name).sort());
  for (const [name, , kind] of MCP_TOOL_SUMMARY) {
    assert.equal(submission.tools[name].annotations.readOnlyHint, kind === "read", name);
    assert.equal(submission.tools[name].annotations.destructiveHint, false, name);
    for (const text of Object.values(submission.tools[name].justifications)) assert.ok(text.length > 20, name);
  }
  assert.ok(submission.test_cases.length >= 3 && submission.negative_test_cases.length >= 3);
  for (const path of [".claude-plugin/marketplace.json", ".agents/plugins/marketplace.json", ".cursor-plugin/marketplace.json"]) {
    const marketplace = read(path);
    assert.equal(marketplace.plugins[0].source, "./plugins/seo-studio");
    assert.ok(existsSync(new URL("../../plugins/seo-studio/", import.meta.url)));
  }
  const versions = [".claude-plugin", ".codex-plugin", ".cursor-plugin"].map((dir) => read(`plugins/seo-studio/${dir}/plugin.json`).version);
  assert.equal(new Set(versions).size, 1);
});

test("agent setup: commands use our marketplace and plugin names, prompts only name real tools", () => {
  const marketplace = JSON.parse(readFileSync(new URL("../../.claude-plugin/marketplace.json", import.meta.url), "utf8"));
  const pluginName = marketplace.plugins[0].name;
  assert.match(AGENT_COMMANDS.claudeInstall, new RegExp(`/plugin install ${pluginName}@${marketplace.name}`));
  assert.ok(AGENT_COMMANDS.claudeInstall.includes(PLUGIN_REPO));
  assert.ok(existsSync(new URL(`../../plugins/seo-studio/skills/seo-coach/SKILL.md`, import.meta.url)));
  const url = "https://example.test/api/mcp";
  const update = updatePrompt(url);
  assert.ok(update.includes(url) && update.includes("example.test/mcp#skills"));
  assert.ok(setupPrompt(url).includes("/plugin install seo-studio@seo-studio"));
  const real = new Set(MCP_TOOL_SUMMARY.map(([name]) => name));
  for (const text of [update, setupPrompt(url), CHECK_PROMPT]) for (const [, name] of text.matchAll(/\b((?:list|get|run|discover|suggest|search)_[a-z_]+)\b/g)) assert.ok(real.has(name), `${name} is not a real tool`);
});

test("docs: every dashboard page in the sidebar has a description on /doc", async () => {
  const { featureGroups } = await import("../../src/lib/docs/features.ts");
  const items = featureGroups().flatMap((group) => group.items);
  assert.ok(items.length >= 30);
  for (const item of items) assert.ok(item.text.length > 15, `${item.href} has no description`);
});

test("plugin: the setup skill is the current setup prompt, so the two never drift", () => {
  const skill = readFileSync(new URL("../../plugins/seo-studio/skills/setup-seo-studio/SKILL.md", import.meta.url), "utf8");
  assert.ok(skill.includes(setupPrompt("https://seostudio.vercel.app/api/mcp")), "regenerate setup-seo-studio/SKILL.md from setupPrompt");
  assert.ok(existsSync(new URL("../../plugins/seo-studio/skills/deslop/LICENSE", import.meta.url)), "deslop is MIT and must keep its licence");
});

test("chatgpt: Add to ChatGPT opens the SEO Studio plugin page", async () => {
  const { CHATGPT_PLUGIN_URL, listings } = await import("../../src/lib/mcp/setup.ts");
  assert.match(CHATGPT_PLUGIN_URL, /^https:\/\/chatgpt\.com\/plugins\/plugin_asdk_app_[a-f0-9]+$/);
  if (!process.env.NEXT_PUBLIC_CHATGPT_PLUGIN_URL) assert.equal(listings().chatgpt, CHATGPT_PLUGIN_URL);
  assert.ok(setupPrompt("https://seostudio.vercel.app/api/mcp", listings()).includes(CHATGPT_PLUGIN_URL));
});
