/** Generation and chat that add the website's saved data to the prompt ("with site data" mode). */
import { estimateCost, DEFAULT_MODEL } from "./models";
import { buildPrompt, SYSTEM_PROMPT, taskOutputTokens, taskTemperature } from "./prompts";
import { withRagContext } from "./rag";
import { aiText } from "./provider";
import type { AiGenRequest, AiGenResponse, AiUsageMeta } from "./types";

function usageFor(modelId: string, usage: { promptTokens: number; completionTokens: number; totalTokens: number }): AiUsageMeta {
  return { ...usage, estimatedCostUsd: estimateCost(modelId, usage.promptTokens, usage.completionTokens) };
}

/** Non-chat generation: single prompt → structured output via a RunnableSequence chain. */
export async function siteDataGenerate(req: AiGenRequest, ragContext = ""): Promise<AiGenResponse> {
  const start = Date.now();
  const modelId = req.model ?? DEFAULT_MODEL;
  const task = req.task;

  const rawPrompt = buildPrompt(task, req.context);
  const workspaceContext = [req.context.siteData, ragContext].filter((item): item is string => typeof item === "string" && Boolean(item.trim())).join("\n\n");
  const augmentedPrompt = workspaceContext ? withRagContext(rawPrompt, workspaceContext) : rawPrompt;

  const result = await aiText({ model: modelId, instructions: SYSTEM_PROMPT, prompt: augmentedPrompt, maxOutputTokens: taskOutputTokens(task), temperature: taskTemperature(task) });
  return { result: result.text, model: modelId, mode: "langchain", usage: usageFor(modelId, result.usage), durationMs: Date.now() - start };
}

/** Conversational chat with optional RAG context and message history. */
export async function siteDataChat(req: AiGenRequest, ragContext = ""): Promise<AiGenResponse> {
  const start = Date.now();
  const modelId = req.model ?? DEFAULT_MODEL;
  const ctx = req.context;

  const userMessage = ctx.question?.trim() || "Hello, how can you help with SEO?";
  const augmentedMessage = ragContext ? withRagContext(userMessage, ragContext) : userMessage;

  const result = await aiText({ model: modelId, instructions: SYSTEM_PROMPT, messages: ctx.history, prompt: augmentedMessage, maxOutputTokens: taskOutputTokens("chat"), temperature: taskTemperature("chat") });
  return { result: result.text, model: modelId, mode: "langchain", usage: usageFor(modelId, result.usage), durationMs: Date.now() - start };
}
