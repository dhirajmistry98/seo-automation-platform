import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";

const root = "src/app/dashboard";
const pages = (dir) => readdirSync(dir).flatMap((name) => { const full = join(dir, name); return statSync(full).isDirectory() ? pages(full) : name === "page.tsx" ? [full] : []; });
/** A page is protected by its own check, a shared page wrapper, or a layout below the dashboard root. */
const guard = /requireUser\(|redirect\("\/login|<SiteDataPage|<SiteToolPage/;
function protectedPage(file) {
  if (guard.test(readFileSync(file, "utf8"))) return true;
  for (let dir = dirname(file); dir !== root; dir = dirname(dir)) { const layout = join(dir, "layout.tsx"); if (existsSync(layout) && guard.test(readFileSync(layout, "utf8"))) return true; }
  return false;
}

test("dashboard: every page sends signed-out visitors to login", () => {
  // Invitation links must open before sign-in.
  const open = pages(root).filter((file) => !file.includes("invitations/accept") && !protectedPage(file));
  assert.deepEqual(open, []);
});
