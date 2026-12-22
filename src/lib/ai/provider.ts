/**
 * Every AI call goes through the Vercel AI SDK here.
 * Text generation uses OpenRouter when OPENROUTER_API_KEY is set, otherwise Google directly with GEMINI_API_KEY.
 * Google Search grounding always uses Google, because it measures what Gemini itself finds.
 */
import { APICallError, Output, RetryError, generateText, type ModelMessage } from "ai";
import { createGoogle } from "@ai-sdk/google";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";

export type AiProviderName = "openrouter" | "google";
export type AiMessage = { role: "user" | "assistant"; content: string };

export function aiProvider(): AiProviderName | null {
  if (process.env.OPENROUTER_API_KEY?.trim()) return "openrouter";
  if (process.env.GEMINI_API_KEY?.trim()) return "google";
  return null;
}

/** Models this app names that OpenRouter no longer serves, with the one to use in their place. */
const REPLACED_ON_OPENROUTER: Record<string, string> = { "google/gemini-2.5-flash": "google/gemini-3.8-flash" };

/** OpenRouter names models "vendor/model". OPENROUTER_MODEL overrides the choice for every request. */
export function openRouterModelId(modelId: string) {
  const id = modelId.includes("/") ? modelId : `google/${modelId}`;
  return process.env.OPENROUTER_MODEL?.trim() || (REPLACED_ON_OPENROUTER[id] ?? id);
}

export function languageModel(modelId: string) {
  const provider = aiProvider();
  if (provider === "openrouter") {
    const id = openRouterModelId(modelId);
    // Thinking counts against maxOutputTokens, so at default effort short replies come back nearly empty.
    const settings = id.startsWith("google/") ? { reasoning: { effort: "low" as const } } : {};
    return createOpenRouter({ apiKey: process.env.OPENROUTER_API_KEY!.trim(), appName: "SEO Studio" }).chat(id, settings);
  }
  if (provider === "google") return createGoogle({ apiKey: process.env.GEMINI_API_KEY!.trim() })(modelId);
  throw new Error("No AI provider is configured. Set OPENROUTER_API_KEY or GEMINI_API_KEY.");
}

/** The HTTP status behind an AI SDK error, if the provider answered at all. */
export function aiErrorStatus(error: unknown): number | undefined {
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  return APICallError.isInstance(cause) ? cause.statusCode : undefined;
}

type Options = {
  model: string;
  instructions?: string;
  prompt?: string;
  messages?: AiMessage[];
  maxOutputTokens: number;
  temperature: number;
  timeoutMs?: number;
  maxRetries?: number;
};

function request({ model, instructions, prompt, messages, maxOutputTokens, temperature, timeoutMs = 60_000, maxRetries = 1 }: Options) {
  return {
    model: languageModel(model),
    ...(instructions ? { instructions } : {}),
    messages: [...(messages ?? []), ...(prompt ? [{ role: "user" as const, content: prompt }] : [])] satisfies ModelMessage[],
    maxOutputTokens,
    temperature,
    maxRetries,
    abortSignal: AbortSignal.timeout(timeoutMs),
  };
}

export async function aiText(options: Options) {
  const result = await generateText(request(options));
  const promptTokens = result.usage.inputTokens ?? 0;
  const completionTokens = result.usage.outputTokens ?? 0;
  return { text: result.text, usage: { promptTokens, completionTokens, totalTokens: result.usage.totalTokens ?? promptTokens + completionTokens } };
}

/** A reply that must be JSON. Throws when the provider fails or answers with something else. */
export async function aiJson(options: Options): Promise<unknown> {
  const result = await generateText({ ...request(options), output: Output.json() });
  return result.output;
}

export type GroundingChunk = { web?: { uri?: string; title?: string } };

/** Asks Gemini with Google Search switched on and returns the answer with the pages it used. */
export async function groundedAnswer(prompt: string, options: { model: string; maxOutputTokens: number; temperature: number; timeoutMs: number }) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("not-configured");
  const google = createGoogle({ apiKey: key });
  const result = await generateText({
    model: google(options.model),
    tools: { google_search: google.tools.googleSearch({}) },
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    temperature: options.temperature,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(options.timeoutMs),
  });
  const metadata = result.providerMetadata?.google as { groundingMetadata?: { groundingChunks?: GroundingChunk[] } | null } | undefined;
  return { text: result.text.trim(), chunks: metadata?.groundingMetadata?.groundingChunks ?? [] };
}
