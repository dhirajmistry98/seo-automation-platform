/** The agent's language model: Groq open-weight models first, the app's existing providers only as a fallback. */
import { createGroq } from "@ai-sdk/groq";
import { aiProvider, languageModel } from "@/lib/ai/provider";

export const GROQ_MODELS = [
  { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B (open weights)", recommended: true },
  { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B (open weights, faster)" },
  { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B (open weights)" },
] as const;
export const DEFAULT_AGENT_MODEL = GROQ_MODELS[0].id;

export const groqConfigured = () => Boolean(process.env.GROQ_API_KEY?.trim());
export const agentAvailable = () => groqConfigured() || aiProvider() !== null;

export function agentModelId(requested?: unknown) {
  if (typeof requested === "string" && GROQ_MODELS.some((model) => model.id === requested)) return requested;
  return process.env.GROQ_MODEL?.trim() || DEFAULT_AGENT_MODEL;
}

export function agentModel(requested?: unknown) {
  const id = agentModelId(requested);
  if (groqConfigured()) return { provider: "groq" as const, id, model: createGroq({ apiKey: process.env.GROQ_API_KEY!.trim() })(id) };
  if (aiProvider()) return { provider: aiProvider()!, id: "gemini-2.5-flash", model: languageModel("gemini-2.5-flash") };
  console.warn("AI agent unavailable: no model provider is configured (set GROQ_API_KEY).");
  throw new Error("The AI agent is temporarily unavailable. Please try again later.");
}

/**
 * Model tiers: a fast, cheap model for high-volume steps (many titles and descriptions) and the heavier model for
 * planning and for edits that must match real content or code exactly. Chat uses the dropdown; automation uses this.
 */
export const MODEL_TIERS = { bulk: "openai/gpt-oss-20b", heavy: "openai/gpt-oss-120b" } as const;
export type ModelTier = keyof typeof MODEL_TIERS;
export const tierFor = (work: { bodyEdits?: boolean; code?: boolean }): ModelTier => (work.bodyEdits || work.code ? "heavy" : "bulk");
