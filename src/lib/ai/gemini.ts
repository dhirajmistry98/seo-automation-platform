import { estimateCost, DEFAULT_MODEL, FALLBACK_MODEL } from "./models";
import { buildPrompt, SYSTEM_PROMPT, taskOutputTokens, taskTemperature } from "./prompts";
import { withRagContext } from "./rag";
import { aiErrorStatus, aiProvider, aiText } from "./provider";
import type { AiGenRequest, AiGenResponse, AiUsageMeta } from "./types";

/** Temporary Google overload (503). Checked before the generic "fetch" network message, which it also contains. */
function isOverloaded(msg: string) {
  return /\b503\b|high demand|overloaded|UNAVAILABLE/i.test(msg);
}

function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const status = aiErrorStatus(err);
  if (status === 503 || isOverloaded(msg)) return "The AI model is very busy right now. Please try again in a moment, or pick another model in AI Studio settings.";
  if (status === 404 || msg.includes("no longer available")) return "The selected AI model is no longer available. Go to AI Studio → Config and choose a different model.";
  if (status === 401 || status === 403 || msg.includes("API key") || msg.includes("API_KEY")) return "The AI service rejected this request. Please try again later.";
  if (status === 402) return "The AI service is temporarily out of capacity. Please try again later.";
  if (status === 429 || msg.includes("quota") || msg.includes("RESOURCE_EXHAUSTED")) return "AI quota exceeded. Please wait a moment and try again, or check your provider usage limits.";
  if (msg.includes("No AI provider")) return "AI is temporarily unavailable. Please try again later.";
  if (msg.includes("network") || msg.includes("fetch") || msg.includes("ECONNREFUSED")) return "Could not reach the AI service. Check your internet connection and try again.";
  if (msg.includes("safety") || msg.includes("SAFETY")) return "The request was blocked by the AI safety filter. Try rephrasing your input.";
  return "AI generation failed. Please try again or switch to a different model in AI Studio settings.";
}

async function geminiGenerateOnce(req: AiGenRequest): Promise<AiGenResponse> {
  const start = Date.now();
  const modelId = req.model ?? DEFAULT_MODEL;
  const task = req.task;
  const ctx = req.context;
  const basePrompt = buildPrompt(task, ctx);
  const prompt = ctx.siteData ? withRagContext(basePrompt, ctx.siteData) : basePrompt;
  try {
    const result = await aiText({ model: modelId, instructions: SYSTEM_PROMPT, messages: task === "chat" ? ctx.history : undefined, prompt, maxOutputTokens: taskOutputTokens(task), temperature: taskTemperature(task) });
    const usage: AiUsageMeta = { ...result.usage, estimatedCostUsd: estimateCost(modelId, result.usage.promptTokens, result.usage.completionTokens) };
    return { result: result.text, model: modelId, mode: "raw", usage, durationMs: Date.now() - start };
  } catch (err) {
    throw new Error(friendlyError(err));
  }
}

export async function geminiGenerate(req: AiGenRequest): Promise<AiGenResponse> {
  try {
    return await geminiGenerateOnce(req);
  } catch (err) {
    const chosen = req.model ?? DEFAULT_MODEL;
    const raw = err instanceof Error ? err.message : "";
    // friendlyError already turned the cause into text; retry once on a stable model when it was overload or retirement.
    if (chosen !== FALLBACK_MODEL && /very busy|no longer available/i.test(raw)) return geminiGenerateOnce({ ...req, model: FALLBACK_MODEL });
    throw err;
  }
}

export async function geminiTestConnection(modelId = DEFAULT_MODEL): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!aiProvider()) throw new Error("No AI provider is configured.");
    const { text } = await aiText({ model: modelId, prompt: "Reply with the single word: connected", maxOutputTokens: 1000, temperature: 0 });
    if (!text.toLowerCase().includes("connected")) throw new Error("Unexpected response.");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: friendlyError(err) };
  }
}
