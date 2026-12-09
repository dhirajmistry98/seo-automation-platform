import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MCP_PROMPTS, MCP_TOOL_SUMMARY, claudeAddLink, setupPrompt } from "../../src/lib/mcp/setup.ts";

const route = readFileSync(new URL("../../src/app/api/mcp/route.ts", import.meta.url), "utf8");

test("mcp page: every listed tool exists on the server and every server tool is listed", () => {
  const real = [...route.matchAll(/^  \{ name: "([a-z_]+)", description/gm)].map((match) => match[1]).sort();
  assert.deepEqual(MCP_TOOL_SUMMARY.map(([name]) => name).sort(), real);
});

test("mcp page: prompts only name tools that exist", () => {
  const tools = new Set(MCP_TOOL_SUMMARY.map(([name]) => name));
  for (const prompt of MCP_PROMPTS) {
    const used = prompt.text("example.com").match(/\b(?:get|run|list|search|suggest|discover)_[a-z_]+/g) ?? [];
    for (const name of used) assert.ok(tools.has(name), `${prompt.name} uses unknown tool ${name}`);
  }
});

test("mcp page: the Claude link carries the name and the encoded address", () => {
  const link = new URL(claudeAddLink("https://example.com/api/mcp"));
  assert.equal(link.origin + link.pathname, "https://claude.ai/customize/connectors");
  assert.equal(link.searchParams.get("modal"), "add-custom-connector");
  assert.equal(link.searchParams.get("connectorUrl"), "https://example.com/api/mcp");
  assert.match(setupPrompt("https://example.com/api/mcp"), /never ask me to paste it/);
});
