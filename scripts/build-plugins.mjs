// Zips plugins/seo-studio into the downloads served from /downloads. Run after changing a skill: npm run build:plugins
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const root = resolve(import.meta.dirname, "..");
const source = join(root, "plugins", "seo-studio");
const integration = join(root, "integrations", "seo-studio-agent-plugin");
const out = join(root, "public", "downloads");
const skillNames = ["ai-prompt-research", "ai-visibility-audit", "competitive-landscape", "competitor-analysis", "keyword-clustering", "keyword-research", "link-prospecting", "local-seo", "seo-audit", "seo-coach", "seo-project-setup", "seo-report"];
mkdirSync(out, { recursive: true });
mkdirSync(join(out, "skills"), { recursive: true });
const zip = (cwd, target, items) => execFileSync("zip", ["-qr", "-X", target, ...items, "-x", "*.DS_Store"], { cwd });
const stage = mkdtempSync(join(tmpdir(), "seo-studio-plugin-"));
try {
  const chatgpt = join(stage, "chatgpt"), claude = join(stage, "claude");
  for (const dir of [chatgpt, claude, join(chatgpt, "skills"), join(claude, "skills"), join(chatgpt, "assets"), join(claude, "assets")]) mkdirSync(dir, { recursive: true });
  for (const file of ["plugin.json", "mcp.json", "LICENSE", "README.md", "assets/icon.png"]) cpSync(join(integration, file), join(chatgpt, file), { recursive: true });
  for (const file of [".claude-plugin", ".mcp.json", "LICENSE", "README.md", "assets/icon.png"]) cpSync(join(integration, file), join(claude, file), { recursive: true });
  for (const name of skillNames) {
    cpSync(join(integration, "skills", name), join(chatgpt, "skills", name), { recursive: true });
    cpSync(join(integration, "skills", name), join(claude, "skills", name), { recursive: true });
  }
  writeFileSync(join(chatgpt, "UPLOAD.txt"), "SEO Studio ChatGPT plugin bundle: one MCP app plus twelve SEO Studio skills. Upload this ZIP through the ChatGPT plugin/app publishing flow. The server URL and OAuth setup are in mcp.json.\n");
  writeFileSync(join(claude, "UPLOAD.txt"), "SEO Studio Claude plugin bundle: one MCP connector plus twelve SEO Studio skills. Upload/install this plugin package through Claude's plugin flow. The MCP URL and OAuth setup are in .mcp.json.\n");
  zip(chatgpt, join(out, "seo-studio-chatgpt-plugin.zip"), ["."]);
  zip(chatgpt, join(out, "seo-studio-plugin.zip"), ["."]);
  zip(claude, join(out, "seo-studio-claude-connector.zip"), ["."]);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
for (const name of skillNames) zip(join(source, "skills"), join(out, "skills", `${name}.zip`), [name]);
console.log("built ChatGPT and Claude bundles with", skillNames.length, "skills plus", skillNames.length, "individual skill zips; prior downloads left in place");
