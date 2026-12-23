import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { getAiConfig, recordUsage, ensureAiIndexes, safeTask, safeMode, zeroUsage } from "@/lib/ai/config";
import { isValidModel } from "@/lib/ai/models";
import { geminiGenerate } from "@/lib/ai/gemini";
import { siteDataGenerate } from "@/lib/ai/site-data-generate";
import { findAccessibleWebsite } from "@/lib/organizations";
import { summaryData } from "@/lib/ai/site-defaults";
import { retrieveWorkspaceContext } from "@/lib/ai/workspace-context";
import { isSameOriginRequest, readJsonLimited, sameOriginError } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import type { AiGenRequest } from "@/lib/ai/types";

export const maxDuration = 60;
const noStore = { "Cache-Control": "no-store" };
const fail = (msg: string, status = 400, extra?: Record<string, string>) =>
  NextResponse.json({ error: msg }, { status, headers: { ...noStore, ...extra } });

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const session = await auth();
  if (!session?.user?.id) return fail("Authentication required.", 401);

  const db = (await clientPromise).db();
  const rateLimitResult = await consumeRateLimit(db, "ai:generate", session.user.id, 20, 60_000);
  if (!rateLimitResult.allowed) return fail("Too many AI requests. Please wait a moment.", 429, { "Retry-After": String(rateLimitResult.retryAfterSeconds) });

  const parsed = await readJsonLimited<{ task?: unknown; mode?: unknown; model?: unknown; context?: unknown }>(request, 16_384);
  if (!parsed.ok) return fail("Invalid request body.", parsed.status);

  const task = safeTask(parsed.value.task);
  if (!task) return fail("Invalid or missing task.");
  if (task === "chat") return fail("Use /api/ai/chat for conversational requests.");

  const config = await getAiConfig(db, session.user.id);
  const mode = safeMode(parsed.value.mode) ?? config.mode;
  const model = isValidModel(parsed.value.model) ? parsed.value.model : config.model;
  const submittedContext = (typeof parsed.value.context === "object" && parsed.value.context !== null ? parsed.value.context : {}) as AiGenRequest["context"];
  const domain = typeof submittedContext.domain === "string" ? submittedContext.domain.trim().toLowerCase().slice(0, 253) : "";
  const context: AiGenRequest["context"] = { ...submittedContext, ...(domain ? { domain } : {}) };

  const req: AiGenRequest = { task, mode, model, context };

  // Ground generation in current connected reports and the website knowledge base.
  if (domain) {
    const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
    if (!website) return fail("Website not found or this account does not have report access.", 404);
    const query = context.keyword || context.title || context.description || task;
    if (task === "audit-summary" || task === "report-narrative") {
      // These two write about real saved figures. Without any, say so instead of letting the model guess.
      const data = await summaryData(db, website).catch(() => null);
      if (!data || (task === "audit-summary" && !data.audit)) return fail(task === "audit-summary" ? "There is no completed site audit for this website yet. Run a site audit first, then generate the summary." : "There is no saved audit or Search Console data for this website yet. Run a site audit or connect Search Console first.", 409);
      if (task === "audit-summary") context.auditData = data.audit; else context.reportData = data;
    }
    context.siteData = await retrieveWorkspaceContext(db, session.user.id, website, query).catch(() => "");
  }

  let response;
  try {
    response = mode === "langchain"
      ? await siteDataGenerate(req)
      : await geminiGenerate(req);
  } catch (err) {
    const error = err instanceof Error ? err.message : "AI generation failed.";
    await ensureAiIndexes(db).catch(() => undefined);
    await recordUsage(db, { userId: session.user.id, task, mode, model, usage: zeroUsage(), durationMs: 0, success: false, error, createdAt: new Date() }).catch(() => undefined);
    return fail(error, 500);
  }

  await ensureAiIndexes(db).catch(() => undefined);
  await recordUsage(db, { userId: session.user.id, task, mode, model, usage: response.usage, durationMs: response.durationMs, success: true, createdAt: new Date() }).catch(() => undefined);

  return NextResponse.json({ result: response.result, model: response.model, mode: response.mode, usage: response.usage, durationMs: response.durationMs }, { headers: noStore });
}
