---
name: setup-seo-studio
description: "Set up SEO Studio in the current AI agent. Use when someone pastes the SEO Studio setup prompt or asks to connect the SEO Studio plugin, MCP server and skills."
---

Set up SEO Studio in this agent. Do what you can; guide me through anything that needs my input.

## 1. Check this agent

- Identify this agent and its version. Ask only if you cannot tell.
- Check for an existing SEO Studio connection. Preserve other integrations and avoid duplicates.

## 2. If this is ChatGPT

If I pasted this into a regular ChatGPT conversation (web or desktop app), you cannot install SEO Studio from here. Don't run commands or edit files. Instead, give me these steps and stop:

1. Open [ChatGPT Plugins](https://chatgpt.com/plugins), select **+**, then **Add custom MCP server**. Name it SEO Studio, paste https://seostudio.vercel.app/api/mcp as the public HTTPS endpoint, and choose OAuth. This option depends on your ChatGPT plan and workspace permissions.
2. Sign in to SEO Studio and approve the connection.
3. Start a new chat, select SEO Studio from the **+** menu, and send: "Use SEO Studio to list my websites."

## 3. Connect the server

SEO Studio is a remote MCP server (HTTP): `https://seostudio.vercel.app/api/mcp`. Use the name `seo-studio`.

- **Claude on the web or desktop app:** you cannot add connectors from this chat, so don't run commands. Tell me to open [Claude Connectors](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=SEO+Studio&connectorUrl=https%3A%2F%2Fseostudio.vercel.app%2Fapi%2Fmcp), choose **+ Add → Add custom connector** if the form is not already open, paste https://seostudio.vercel.app/api/mcp if needed, select OAuth, and confirm. Then I approve access on the SEO Studio screen.
- **Claude Code:** run `claude mcp add --transport http --scope user seo-studio https://seostudio.vercel.app/api/mcp`. Check the installed version's help first.
- **Cursor, VS Code, Gemini CLI and other agents:** check the agent's current documentation for adding a remote HTTP MCP server, then add the same address.
- **Plugin with skills (recommended where supported):** Claude Code: `/plugin marketplace add dhirajmistry98/seo-automation-platform` then `/plugin install seo-studio@seo-studio`. Codex CLI: `codex plugin marketplace add dhirajmistry98/seo-automation-platform`, `codex plugin add seo-studio@seo-studio`, then `codex mcp login seo-studio`. Check the installed version's help first.
- The direct MCP connector provides guided prompts. The installable SEO Studio plugin also includes workflow skills. If this client does not show them, use the connected tools with plain-language requests.

## 4. Sign in

- Prefer OAuth and let me approve login in my browser.
- If this client cannot use OAuth, send me to https://seostudio.vercel.app/dashboard/integrations, then **Developer tools**, to create an access key. Have me enter it in the client's secret settings or environment, never in chat or a repository.

## 5. Reload and verify

- Use the agent's native reload flow. Prefer automatic discovery or an in-place reload; restart only if needed to load the new tools.
- Once the tools load in this session, run list_websites and get_full_seo_review on one site. Both are free reads. If a reload needs my action, give the instructions rather than repeatedly retrying unavailable tools.
- Track installation, sign-in and verification separately. A connected server is not proof that this session can use its tools. Never claim verification before the reads succeed.
- If list_websites returns nothing, tell me to add and verify my website at https://seostudio.vercel.app/dashboard/websites. You cannot create it.
- Do not run paid or long checks during installation.

## 6. Finish with a short handoff

Keep progress updates brief. The final reply must be **140 words or fewer** and follow this template:

**Status**
[Briefly say what succeeded or what blocked setup.]

**Next**

1. `[Give the native reload command or UI action for this agent, only if needed.]` Then say "Check that SEO Studio is connected." Approve sign-in if prompted.
2. Try one of these:
   - `[SEO audit prompt]` **(recommended)**: the 1 or 2 fixes most likely to bring more traffic.
   - `[Keyword research prompt]`: topics worth writing about, from your own search data.
   - `[Competitor analysis prompt]`: who really competes with you, with evidence links.
   - `[SEO coach prompt]`: learn how to start with SEO using your own site.

Adapt the template to the actual result:

- If I must add the connector by hand, replace step 1 with those clicks.
- If setup failed, name the blocker and replace reload with the fix. If fully verified, say it is ready and omit reload.
- Invoke each MCP prompt the way this agent does (its prompt picker, a slash command such as `/mcp__seo-studio__seo_audit` in Claude Code, or a plain-language request). Use the discovered prompt names; do not invent aliases.
- Keep tool names in your checks, not the final reply. Omit versions, paths, connection details, other integrations and cleanup commands unless they explain the blocker or I ask. Do not add more sections or a verification checklist.
