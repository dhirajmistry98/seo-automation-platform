import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { CHATGPT_PLUGINS_URL, MCP_PROMPTS, MCP_TOOL_SUMMARY, PLUGIN_SKILLS, claudeAddLink, setupPrompt } from "../../src/lib/mcp/setup.ts";
import mcpRoute from "../../src/app/api/mcp/route.ts";

const route = readFileSync(new URL("../../src/app/api/mcp/route.ts", import.meta.url), "utf8");

test("mcp page: every listed tool exists on the server and every server tool is listed", () => {
  const real = [...route.matchAll(/^  \{ name: "([a-z_]+)", description/gm)].map((match) => match[1]).sort();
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
    assert.equal(tool.annotations.readOnlyHint, tool.name !== "discover_competitors");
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
  assert.deepEqual(PLUGIN_SKILLS.map(([name]) => name).sort(), folders);
  for (const name of folders) assert.ok(existsSync(new URL(`../../public/downloads/skills/${name}.zip`, import.meta.url)), `${name}.zip missing: run npm run build:plugins`);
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
