// Runs one skill script in isolation. The default backend is a locked-down container: no network, read-only root
// filesystem, all capabilities dropped, non-root user, and CPU, memory, process and time limits.
// `local-dev` runs the script as a plain child process with a scrubbed environment. It is NOT isolated and is
// refused unless SKILL_SANDBOX=local-dev is set explicitly (used by tests and local development only).
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { randomBytes } from "node:crypto";

export const LIMITS = { stdoutBytes: 64_000, outputFiles: 10, outputBytes: 8_000_000, maxTimeoutMs: 120_000 };
const INTERPRETERS = { ".py": ["python3"], ".js": ["node"], ".mjs": ["node"], ".sh": ["bash"], ".ts": ["node", "--experimental-strip-types"] };

export function interpreterFor(script) {
  const ext = script.slice(script.lastIndexOf(".")).toLowerCase();
  return INTERPRETERS[ext] ?? null;
}

const inside = (root, path) => { const full = resolve(root, path); return full === root || full.startsWith(root + sep) ? full : null; };

/** Writes the skill's files and the user's input files; refuses any path that would leave its directory. */
export function stage(payload) {
  const base = mkdtempSync(join(tmpdir(), "seo-skill-"));
  const dirs = { base, skill: join(base, "skill"), input: join(base, "in"), out: join(base, "out") };
  for (const dir of Object.values(dirs)) mkdirSync(dir, { recursive: true });
  for (const file of payload.files) {
    const target = inside(dirs.skill, file.path);
    if (!target) throw new Error(`Unsafe file path in skill: ${file.path}`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, Buffer.from(file.content, file.encoding === "base64" ? "base64" : "utf8"));
  }
  for (const file of payload.inputs ?? []) {
    const target = inside(dirs.input, file.name);
    if (!target) throw new Error(`Unsafe input file name: ${file.name}`);
    writeFileSync(target, file.content);
  }
  return dirs;
}

export function dockerArgs(name, dirs, interpreter, script, args, image) {
  return ["run", "--rm", "--name", name, "--network", "none", "--read-only", "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
    "--pids-limit", "128", "--memory", "512m", "--memory-swap", "512m", "--cpus", "1", "--user", "65534:65534", "-e", "HOME=/tmp", "-e", "PYTHONDONTWRITEBYTECODE=1",
    "-v", `${dirs.skill}:/skill:ro`, "-v", `${dirs.input}:/in:ro`, "-v", `${dirs.out}:/out:rw`, "-w", "/out", image, ...interpreter, `/skill/${script}`, ...args];
}

function collectOutputs(dir) {
  const files = [];
  let total = 0;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (!statSync(path).isFile() || !/^[A-Za-z0-9._-]{1,100}$/.test(name)) continue;
    const data = readFileSync(path);
    total += data.length;
    if (files.length >= LIMITS.outputFiles || total > LIMITS.outputBytes) break;
    files.push({ name, base64: data.toString("base64"), contentType: guessType(name) });
  }
  return files;
}
const guessType = (name) => ({ ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".csv": "text/csv", ".txt": "text/plain", ".md": "text/markdown", ".html": "text/plain", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation" })[name.slice(name.lastIndexOf(".")).toLowerCase()] ?? "application/octet-stream";

export async function runScript(payload, { mode = process.env.SKILL_SANDBOX || "docker", image = process.env.SKILL_SANDBOX_IMAGE || "seo-studio-skill-runner:latest", spawnImpl = spawn } = {}) {
  if (mode !== "docker" && mode !== "local-dev") throw new Error("SKILL_SANDBOX must be docker or local-dev.");
  const interpreter = interpreterFor(payload.script);
  if (!interpreter) throw new Error(`Unsupported script type: ${payload.script}`);
  const timeoutMs = Math.min(Number(payload.timeoutMs) || 60_000, LIMITS.maxTimeoutMs);
  const dirs = stage(payload);
  try {
    const name = `seo-skill-${randomBytes(6).toString("hex")}`;
    const [cmd, args, options] = mode === "docker"
      ? ["docker", dockerArgs(name, dirs, interpreter, payload.script, payload.args ?? [], image), {}]
      : [interpreter[0], [...interpreter.slice(1), join(dirs.skill, payload.script), ...(payload.args ?? [])], { cwd: dirs.out, env: { PATH: process.env.PATH, HOME: dirs.out, SEO_INPUT_DIR: dirs.input, SEO_OUTPUT_DIR: dirs.out } }];
    const result = await new Promise((resolvePromise) => {
      const child = spawnImpl(cmd, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "", stderr = "", timedOut = false;
      const collect = (current, chunk) => (current.length < LIMITS.stdoutBytes ? (current + chunk).slice(0, LIMITS.stdoutBytes) : current);
      child.stdout.on("data", (d) => { stdout = collect(stdout, d); });
      child.stderr.on("data", (d) => { stderr = collect(stderr, d); });
      const timer = setTimeout(() => { timedOut = true; if (mode === "docker") spawnImpl("docker", ["kill", name], { stdio: "ignore" }); child.kill("SIGKILL"); }, timeoutMs);
      child.on("error", (error) => { clearTimeout(timer); resolvePromise({ exitCode: -1, stdout, stderr: `${stderr}${error.message}`, timedOut }); });
      child.on("close", (code) => { clearTimeout(timer); resolvePromise({ exitCode: code ?? -1, stdout, stderr, timedOut }); });
    });
    return { ok: result.exitCode === 0 && !result.timedOut, result: { exitCode: result.exitCode, timedOut: result.timedOut, stdout: result.stdout, stderr: result.stderr, sandbox: mode }, error: result.timedOut ? `Script exceeded the ${timeoutMs / 1000}s limit.` : result.exitCode === 0 ? undefined : `Script exited with code ${result.exitCode}.`, files: collectOutputs(dirs.out) };
  } finally { rmSync(dirs.base, { recursive: true, force: true }); }
}
