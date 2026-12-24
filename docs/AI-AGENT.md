# AI agent, Agent Skills, MCP implementation workflow and worker

## What exists
| Area | Where |
|---|---|
| Agent loop (Groq open-weight models, streaming, tool routing) | `src/lib/agent/runner.ts`, `model.ts`, `routing.ts`, `context.ts` |
| Shared tools used by the agent **and** MCP clients | `src/lib/agent/tools.ts` (via `src/lib/mcp/core-tools.ts`, served by `/api/mcp`) |
| Agent Skills engine (SKILL.md spec, import, store, selection) | `src/lib/skills/*` |
| 14 built-in SEO skills | `skills/seo/*` → embedded by `npm run skills:build` into `src/lib/skills/builtin.generated.ts` |
| Change proposals, approval, WordPress apply/rollback | `src/lib/agent/proposals.ts`, `wordpress.ts`, plugin `wordpress-plugin/seo-studio` v0.6.0 |
| Live verification | `src/lib/agent/verify.ts` (reuses the page checker) |
| Worker (sandbox + Playwright) | `worker/` |
| Connect Claude, ChatGPT, Cursor | Dashboard → **Connect AI apps** (`/dashboard/ai-agents`) |
| UI | Dashboard → **AI agent** (`/dashboard/agent`) |

## Flow
AI client or in-app agent → tools → saved project data → `get_seo_recommendations` (evidence, affected URLs, how to fix in WordPress or code) → `propose_change` → **user approves in the dashboard** → WordPress: SEO Studio applies it through the plugin (before/after preview, history, rollback); Code: the coding agent implements it, opens a PR, calls `record_pull_request` → `verify_change` re-checks the live page → `run_site_tests` runs browser tests.

## Resolving all issues, and proving they are fixed
1. **Plan:** "Resolve all issues" (chat button) makes the agent read `get_seo_recommendations` and call `propose_change` once per fixable issue, tagged with the issue rule. Issues with no automatic fix are reported as **Manual**, never faked.
2. **Review and approve:** Dashboard → AI agent → Changes → *Issue resolution*: tick the fixes you want, **Approve selected (N)**.
3. **Apply:** **Apply approved (N)** sends approved WordPress changes to the site one by one (a failure never stops the rest). Each live page is then re-checked automatically; a change is "verified" only if the page shows it. Code changes stay with your coding agent (pull request, then `verify_change`).
4. **Re-audit:** **Re-audit now** records the open issues, runs a fresh crawl, and compares. An issue is **resolved only when the new audit no longer finds it** (on pages the crawl re-scanned). The panel shows resolved / still open / newly found.
`get_resolution_status` (agent and MCP) returns the same progress. Approve, apply and re-audit exist only as signed-in, same-origin dashboard routes (`/api/agent/resolution`).

## Token budget (Groq free tier is about 8,000 tokens a minute)
A fix request ("review my open issues and propose fixes") costs about 2,300 tokens per model call: a short system prompt, the saved recommendations (fetched once by the server, not by the model), 3 tools, and a 1,500-token output reserve. The model makes one `propose_changes` call for up to 10 fixes instead of one call per fix. Rate-limit (429) responses are retried with the provider's back-off (up to 4 times) before an error is shown. History sent to the model is the last 6 turns, shortened. If you still hit the limit, use a paid Groq tier or choose another model in the dropdown.

## Sites with many pages
Each "resolve issues" request covers up to 10 pages (the `propose_changes` limit, and the token budget). Pages that already have a proposal (proposed, approved, applied or verified) are skipped on the next request, issue groups that are fully covered drop out, and the recommendations report `stillToDo` per issue and `moreAfterThisBatch`. So on a WordPress site with hundreds of pages the user approves a batch, asks "resolve more issues", and the agent moves on to the next pages until none remain.

## What the agent can do (start screen)
On an empty chat the agent shows three cards built from the site's real data (`GET /api/agent/capabilities?domain=`, read-only): **Fix issues** (how many open issue pages have an automatic fix and which need a person, and whether approved fixes go live through WordPress or a GitHub pull request), **Rank for keywords** (uses Search Console and saved keywords, with one-click prompts) and **Data the agent can read** (audit, Search Console, Analytics, saved keywords, WordPress content, GitHub code, each marked *Can read* or *Not connected* with an Open Connections button). The agent reads WordPress through `list_wordpress_content` and `read_wordpress_post`, and code through `find_repo_files` and `read_repo_file`.

## Website platforms (Connections tab)
The first card in Connections asks what the site is built with (`src/lib/agent/platforms.ts`, saved as `websites.platform` through `PUT /api/agent/platform`; the last audit's detected CMS is offered as a one-click choice). The platform decides how approved fixes reach the site:

| Platform type | How fixes are applied |
|---|---|
| WordPress | SEO Studio plugin (live, verified, reversible) |
| Code (Next.js, React, Vue/Nuxt, Angular, Astro/Gatsby, static HTML, PHP/Laravel, Django/Rails) | GitHub pull request; the platform's `codeHint` tells the agent where titles and headings live |
| Website builders, stores and other CMS (Wix, Squarespace, Webflow, Ghost, Framer, Shopify, BigCommerce, Magento, Drupal, Joomla, HubSpot, Blogger, others) | **Guide**: SEO Studio cannot edit these. The agent writes the exact new value per page and the platform's click path; `propose_changes` is not offered to the model |

A connected WordPress plugin or GitHub repository always wins over the chosen platform. The click paths are written from the platforms' public menus and can differ by plan or version, so each guide says to look for the named setting. Add or correct a platform in `platforms.ts` (one entry, plain text). Users can also teach the agent more with imported Agent Skills (Skills tab).

## The SEO Studio script (any website)
Connections > **SEO Studio script** gives the user one line, `<script src="https://<app>/api/public/snippet/<key>" async></script>`, to paste into the head of any site (Shopify theme.liquid, Wix/Webflow/Squarespace custom code, a hand-built page). Once SEO Studio finds the line on the home page (`Check that it is installed`), approved fixes go live through it with `method: "script"`.

- **What it can change:** page title, meta description, canonical, robots meta, JSON-LD structured data and image alt text, per page path. **What it cannot:** redirects, robots.txt, the sitemap, headings and body copy. For those the agent gives the platform's click-by-click steps (`platforms.ts`).
- **How it works:** approved changes are stored in `seo_snippet_overrides` (one document per page). `GET /api/public/snippet/<key>` serves a short JavaScript file (cached 60 s) that sets the values with DOM methods only; values are never turned into HTML. The key only selects the site and grants nothing else.
- **Same safety as WordPress:** the agent proposes, the signed-in user approves, SEO Studio applies, then checks the page, and every change can be rolled back (the earlier value is restored). Removing the script, or the Remove button, retires the key.
- **Checking:** a script change is *verified* only when the page carries the script line **and** the page as the script renders it shows the change. The crawler and re-audit apply the same changes to each fetched page (`renderHtml`), so "resolved" means resolved for visitors and Google.
- **Limit to tell users:** the script runs in the browser. Google renders JavaScript and reads these changes, but some other crawlers (certain AI and social-preview bots) read only the raw HTML. WordPress and GitHub remain the most reliable paths and always take priority: order is WordPress plugin, GitHub, script, then the platform guide.

## Auto-fix (no human, no coding agent)
Dashboard > AI agent > Connections > **Auto-fix**. The site owner (permission `integrations.manage`) turns it on per website after ticking a consent box; it needs WordPress, GitHub or the script connection. Then, with no further clicks:
1. The scheduler calls `/api/cron/auto-fix` every 15 minutes (`.github/workflows/scheduler.yml`). Each call claims one website and fixes **one batch of up to 10 pages**; it comes back in 5 minutes while work remains, or in 6 hours when quiet. The owner can also press **Fix the next batch now**.
2. `runAutoFix` (`src/lib/agent/autofix.ts`) reads the saved recommendations (no model call if nothing is fixable), runs the same agent as the chat, and the agent reads WordPress posts or repository files before proposing exact edits.
3. Each proposal passes `isSafeToAutoApply`: noindex/nofollow, a robots.txt that blocks everything, turning the sitemap off, and redirects that leave the site or point to themselves are **held for a person** in Changes. Everything else is approved, applied and re-checked on the live page with the dashboard's own approve/apply/verify code, so it is recorded, shown under Changes, and WordPress changes can be rolled back.
4. Code sites get a **pull request**. Auto-fix never merges and never writes to the default branch: the change is live only when the owner merges.
5. Every run is stored in `agent_autofix_runs` and the last one is shown on the card.

## Teaching the agent (prompt and context layer)
| Layer | Where | What it does |
|---|---|---|
| Role and rules | `RULES` in `src/lib/agent/context.ts` | Fixed for everyone: use only tool data, propose before applying, read the post or file before editing, format of the reply. |
| Site playbook | Connections > **Teach the agent** (`website.agentPlaybook`, 1,500 characters, `/api/agent/playbook`) | The owner's context, voice, always/never rules and example titles and descriptions. Injected on every chat and every Auto-fix run for that website. It cannot skip approval or the safety check. |
| Task constraints | The run message plus tool schemas | "Resolve all issues", max 10 fixes per call, exact `find`/`replace` text. |
| Skills (SOPs) | `skills/seo/*/SKILL.md`, imported skills | Repeatable procedures. The best matching skill is loaded into the prompt for the request. |
| Model tiers | `MODEL_TIERS` and `tierFor` in `model.ts` | Auto-fix uses the fast `gpt-oss-20b` for high-volume titles and descriptions, and `gpt-oss-120b` when edits must match real post content or code. Chat uses the dropdown. |
| Workspace | Organization > website | The playbook, connections, proposals and runs all belong to the website inside the organization workspace. |

## Live fixes from the chat
After the agent records fixes, the chat shows each one with its page, before/after and reason. **Apply live** (or **Apply all live**) approves, sends the change to the WordPress plugin, and re-checks the live page; the card says "Live and verified" only if the page shows it. **Re-audit to confirm** then confirms the issue is gone. Sites without the WordPress plugin get **Approve** for code changes: SEO Studio cannot edit your source code, so your coding agent makes that change.

## Connections: how fixes are applied without a coding agent

Dashboard > AI agent > **Connections** is where the user gives the agent access. The agent asks for it by name when it is missing.

| Site type | Connection | What happens after the user approves a fix |
|---|---|---|
| WordPress | SEO Studio plugin | SEO Studio applies it through the plugin, checks the live page, and the change can be rolled back. |
| Any code site (Next.js, React, static, PHP…) | GitHub repository + fine-grained token | SEO Studio edits the file on a **new branch** and opens a **pull request**. It never writes to the default branch. The change is live only when the user merges it. |

GitHub flow: the agent calls `find_repo_files` (path words, or exact text such as an H1 from the audit evidence) and `read_repo_file` (numbered lines around a match), then proposes edits with `target.file` and exact `find`/`replace` text. The edit is checked against the real file when it is proposed, so the Changes preview is exactly what the pull request contains; a stale or ambiguous edit is refused. On apply the file is re-read and must be unchanged since the preview. A merged pull request marks the change *applied*; one closed without merging marks it *failed*. Verify and re-audit afterwards, as for WordPress.

- **Token:** a fine-grained personal access token limited to the one repository, with **Contents** and **Pull requests** set to Read and write. It is checked against GitHub on connect, stored encrypted in `github_connections` (same `WORDPRESS_TOKEN_ENCRYPTION_KEY` as the WordPress token), never returned by any API, and removed on disconnect, website deletion or account deletion.
- **Never readable by the agent:** `.env*`, keys, certificates, credentials files, lock files, `node_modules`, build folders, and any path with `..`.
- **Approval:** only the signed-in dashboard can approve and apply. MCP clients and the in-app model can propose, never apply. `find_repo_files` and `read_repo_file` need the `seo:write` scope.
- Without a connection, code proposals still work as before: the user approves them and their own coding agent implements them with the MCP connection.

## Security model
- The in-app chat agent and MCP clients can only **propose**. Auto-fix is the one exception: server-side, per website, only after the owner's recorded consent, and only through the same approve/apply/verify code and safety check. Approve, reject, apply and roll back exist only as signed-in, same-origin dashboard routes (`/api/agent/proposals/[id]`).
- The model never sees `confirmed`; paid/write catalog tools return an estimate and create a single-use approval the user clicks (`/api/agent/approvals/[id]`).
- All data access goes through `findAccessibleWebsite` with role permissions; MCP scopes `seo:read|research|write` gate tools.
- Imported skills: github.com only, size/zip-bomb/zip-slip limits, permissive licence required (Apache-2.0, MIT, BSD, ISC, CC0). Scripts never run in the Vercel app; they run in the worker.
- Worker authenticates with `WORKER_SECRET` (constant-time) and has **no database credentials**; it receives only the claimed job payload. Script containers: `--network none --read-only --cap-drop ALL --pids-limit --memory --cpus`, non-root, time limit; output files capped and downloadable as attachments only.
- Browser tests block every request to non-public addresses (same rules as the crawler).

## Environment variables
| Variable | Where | Purpose |
|---|---|---|
| `GROQ_API_KEY` | app | Agent model provider (required for the agent) |
| `GROQ_MODEL` | app | Optional default model. Built-in choices: `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b` |

AI Studio (SEO Tools, Chat) uses `OPENROUTER_API_KEY`, then `GEMINI_API_KEY`, and falls back to `GROQ_API_KEY` (model `GROQ_MODEL`) when neither is set. Audit Summary and Report Narrative are written from the website's real saved audit and Search Console data, and refuse to run when there is none. End users never see these variable names; missing configuration appears only in server logs.
| `AGENT_MAX_OUTPUT_TOKENS` | app | Optional cap on the answer length per model call (default 1500). Groq counts it against the per-minute token limit |
| `WORKER_SECRET` | app + worker | 32+ char shared secret |
| `APP_URL` | worker | Origin of the deployed app |
| `SKILL_SANDBOX` | worker | `docker` (default) or `local-dev` (**no isolation**, development only) |
| `SKILL_SANDBOX_IMAGE` | worker | Script image, default `seo-studio-skill-runner:latest` |
| `WORKER_JOB_TYPES`, `WORKER_POLL_MS` | worker | Optional |
| `WORDPRESS_TOKEN_ENCRYPTION_KEY` | app | Already required to apply WordPress changes |

## Deployment
1. **App (Vercel):** set `GROQ_API_KEY`, `WORKER_SECRET`. Nothing else changes; the new API routes are normal serverless routes (`/api/agent/*`, `/api/worker/*`). Groq's free on-demand tier allows ~8,000 tokens/minute for GPT-OSS 120B, so the agent sends a small, routed tool set; heavy use needs a Groq paid tier.
2. **Worker (any Docker host; Vercel cannot run browsers or containers):**
   ```
   docker build -f worker/Dockerfile.skill-runner -t seo-studio-skill-runner worker
   docker build -f worker/Dockerfile -t seo-studio-worker .
   docker run -d -e APP_URL=https://<app> -e WORKER_SECRET=<same> -v /var/run/docker.sock:/var/run/docker.sock seo-studio-worker
   ```
   Mounting the Docker socket lets the worker start script containers; run it on a host dedicated to this, or use rootless Docker.
3. **WordPress:** upload plugin v0.6.0 (adds `/app/content`, `/app/content/restore`, `/app/redirects`, `/app/robots`). Revisions must be enabled for content changes to be reversible.
4. **GitHub Actions:** the *Scheduler* workflow needs repository secret `CRON_SECRET` and variable `APP_URL`; unset, it fails every 15 minutes and emails you.

## Importing skills
Dashboard → AI agent → Skills → one-click buttons for **All Anthropic skills, PDF, Word (DOCX), Excel (XLSX), PowerPoint (PPTX), Frontend design and Web app testing**, or paste any public GitHub URL. Verified against the upstream repository: 18 of 19 skills import (all Apache-2.0, including docx, pdf, pptx, xlsx, frontend-design, webapp-testing, mcp-builder, canvas-design); `doc-coauthoring` has no licence and is refused. Bundles take `SKILL.md` and the licence first, so large asset folders (for example fonts) can never crowd them out. Scripts in imported skills (for example the PDF and Office tools) run only in the worker sandbox.

## Tests
- `npm test`, `npm run test:routes` — existing + updated suites.
- `npm run test:integration` — real in-memory MongoDB; skills, workflow, approvals, worker queue; real Chromium browser tests; worker⇄API end-to-end. Needs `cd worker && npm ci && npx playwright install chromium`.
- `npm run test:e2e` — real browser UI test of `/dashboard/agent` (starts `next dev` on port 3217 with an in-memory MongoDB, signs in with a minted session cookie, uses real Chromium; the PDF import test needs internet). Stop any other `next dev` in this folder first.
- Live model test: `node --env-file=.env --import tsx --test tests/integration/agent-live.test.mjs` (skipped without `GROQ_API_KEY`).

## Known limits
- The container sandbox and the worker Docker images are implemented but could not be built or run on the development machine (no Docker); the sandbox command line is unit-tested and the same worker code is tested end to end in `local-dev` mode.
- The WordPress plugin PHP passes the repository's syntax and permission tests but was not run inside a live WordPress.
- Skills are per user (no organisation-wide sharing yet). Imported skills that need Python libraries rely on the skill-runner image.
- Code changes are made by the user's own coding agent; SEO Studio does not store GitHub credentials or open PRs itself.

## Safety checks on proposed changes

- A code change without GitHub is checked against the live page when it is proposed: the page must load, and the text to replace must appear on it exactly once. Invented text is refused. The preview shows the real before and after.
- A page can have only one waiting (proposed, approved or pull request open) fix for the same title, description, canonical, robots or schema value. Reject the old one, or finish it, before proposing another. Approved and failed fixes have a Reject button.
- When nothing is connected, "resolve my issues" gives the exact new values and the platform's steps, and points to the Connections tab. Typing "approved" with nothing waiting gets a plain status reply, with no model call.

## Connect GitHub (GitHub App)

The Connections tab offers **Connect GitHub**. It installs the SEO Studio GitHub App, then you pick one repository per website. The access-token form stays as a fallback ("Use an access token instead"), and it is the only option while the app variables below are unset.

Create the app at GitHub > Settings > Developer settings > GitHub Apps > New GitHub App (use `https://seostudio.vercel.app` below; use your own production origin if it differs):

| Setting | Value |
|---|---|
| Callback URL | `https://seostudio.vercel.app/api/agent/github/app/callback` |
| Setup URL | the same URL, and tick "Redirect on update" |
| Request user authorization (OAuth) during installation | ON (required: it is how SEO Studio confirms you can access the installation) |
| Expire user authorization tokens | ON |
| Webhook URL | `https://seostudio.vercel.app/api/webhooks/github` |
| Webhook secret | a long random string (also set as `GITHUB_APP_WEBHOOK_SECRET`) |
| Repository permissions | Contents: Read and write. Pull requests: Read and write. Metadata: Read-only. Nothing else. |
| Subscribe to events | Installation, Installation repositories (these are the only events used) |
| Where can it be installed | Any account (or Only this account, for a private beta) |

Environment variables (server only, for example in Vercel; never `NEXT_PUBLIC_`):

| Variable | Where it comes from |
|---|---|
| `GITHUB_APP_ID` | App ID on the app's settings page |
| `GITHUB_APP_SLUG` | The app's URL name: `github.com/apps/<slug>` |
| `GITHUB_APP_CLIENT_ID` | Client ID on the app's settings page |
| `GITHUB_APP_CLIENT_SECRET` | Generate a client secret on the settings page |
| `GITHUB_APP_PRIVATE_KEY` | Generate a private key (.pem). Paste it with `\n` for line breaks, or base64 |
| `GITHUB_APP_WEBHOOK_SECRET` | The webhook secret above |

Already required: `AUTH_SECRET` (signs the state) and `NEXT_PUBLIC_APP_URL`. `WORDPRESS_TOKEN_ENCRYPTION_KEY` is still used by the token fallback.

How it stays safe:
- The install flow carries a signed, single-use state tied to the signed-in user and website; it expires after 10 minutes.
- The `installation_id` in the callback URL is not trusted. GitHub user authorization (`code`) is exchanged and the installation must appear in that user's own installations before anything is saved. The user token is used once and dropped.
- Only the installation ID is stored. Installation tokens are created per request on the server, limited to the one selected repository and to Contents (write), Pull requests (write) and Metadata (read), and are held in memory only. A token GitHub rejects is replaced once.
- SEO Studio only creates a `seo-studio/...` branch and opens a pull request. Any other write (the default branch, merging, deleting other branches) is blocked in code.
- Webhooks are verified (HMAC SHA-256 on the raw body). Uninstalling or suspending the app, or removing the repository from it, marks the website's GitHub connection as disconnected. Unsuspending restores it.
- **Disconnect** removes the saved connection. To remove the app's access completely, uninstall the app on GitHub.
