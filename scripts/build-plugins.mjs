// Zips plugins/seo-studio into the downloads served from /downloads. Run after changing a skill: npm run build:plugins
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = join(root, "plugins", "seo-studio");
const out = join(root, "public", "downloads");
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "skills"), { recursive: true });
const zip = (cwd, target, items) => execFileSync("zip", ["-qr", "-X", target, ...items, "-x", "*.DS_Store"], { cwd });
zip(source, join(out, "seo-studio-plugin.zip"), ["."]);
for (const name of readdirSync(join(source, "skills"))) zip(join(source, "skills"), join(out, "skills", `${name}.zip`), [name]);
console.log("built", readdirSync(join(out, "skills")).length, "skill zips and the plugin zip");
