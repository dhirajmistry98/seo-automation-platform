import { randomUUID } from "node:crypto";
import { RetryError } from "ai";
import { guard, fail } from "@/lib/agent/http";
import { agentAvailable } from "@/lib/agent/model";
import { aiErrorStatus } from "@/lib/ai/provider";
import { runAgent, type AgentEvent } from "@/lib/agent/runner";
import { readJsonLimited } from "@/lib/security/request";

export const maxDuration = 300;

type Turn = { role: "user" | "assistant"; content: string };
const cleanHistory = (value: unknown): Turn[] => (Array.isArray(value) ? value : []).slice(-16).flatMap((item) => {
  const { role, content } = (item ?? {}) as Partial<Turn>;
  return (role === "user" || role === "assistant") && typeof content === "string" && content.trim() ? [{ role, content: content.slice(0, 6000) }] : [];
});

/** Streams newline-delimited JSON events: start, text, tool, result, approval, error, done. */
export async function POST(request: Request) {
  const g = await guard(request, "chat", 20);
  if ("response" in g) return g.response;
  if (!agentAvailable()) { console.warn("AI agent unavailable: no model provider is configured (set GROQ_API_KEY)."); return fail("The AI agent is temporarily unavailable. Please try again later.", 503); }
  const parsed = await readJsonLimited<{ message?: unknown; domain?: unknown; history?: unknown; model?: unknown }>(request, 64_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const message = typeof parsed.value.message === "string" ? parsed.value.message.trim().slice(0, 4000) : "";
  if (!message) return fail("Type a message.");
  const domain = typeof parsed.value.domain === "string" && parsed.value.domain.trim() ? parsed.value.domain.trim().toLowerCase().slice(0, 253) : undefined;
  const { db, userId } = g;
  const encoder = new TextEncoder();
  const conversationId = randomUUID();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: AgentEvent) => { try { controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)); } catch { /* client went away */ } };
      let answer = "";
      const tools: string[] = [];
      try {
        const out = await runAgent({ db, userId, domain, message, history: cleanHistory(parsed.value.history), model: parsed.value.model, abortSignal: request.signal, emit: (event) => { if (event.type === "tool") tools.push(event.name); send(event); } });
        answer = out.answer;
      } catch (error) {
        const status = aiErrorStatus(error);
        const cause = (RetryError.isInstance(error) ? error.lastError : error) as { message?: string; responseBody?: string } | undefined;
        // Full detail goes to the server log only; the user gets a plain-language reason.
        console.error("agent failed", { status, message: cause?.message ?? (error instanceof Error ? error.message : "unknown"), body: typeof cause?.responseBody === "string" ? cause.responseBody.slice(0, 500) : undefined });
        const toolCallFailed = status === 400 && /tool|function|json|schema/i.test(`${cause?.message ?? ""} ${cause?.responseBody ?? ""}`);
        send({ type: "error", message: status === 429 || status === 413 ? "The AI provider's rate or token limit was reached. Wait a minute and try again, or ask a narrower question." : toolCallFailed ? "The model produced an invalid tool call. Try again, pick another model in the dropdown, or ask for fewer pages at a time (for example: \"fix the 5 most important pages\")." : error instanceof Error && /not found|access|configured|temporarily unavailable/i.test(error.message) ? error.message : "The agent could not finish this request. Please try again." });
      } finally {
        await db.collection("agent_conversations").insertOne({ id: conversationId, ownerId: userId, domain, question: message.slice(0, 500), answer: answer.slice(0, 20_000), tools, createdAt: new Date() }).catch(() => undefined);
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
