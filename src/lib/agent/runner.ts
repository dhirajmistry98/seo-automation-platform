/**
 * The agent loop. It calls the same tools as external MCP clients (runTool), with one difference: the model can
 * never confirm a write or paid request. Those calls return an estimate and create an approval the user clicks.
 */
import { randomUUID } from "node:crypto";
import { jsonSchema, isStepCount, streamText, tool, type ModelMessage, type ToolSet } from "ai";
import type { Db } from "mongodb";
import { runTool, TOOLS } from "@/lib/mcp/core-tools";
import { CONFIRMATION_TOOLS } from "@/lib/mcp/catalog-definitions";
import { agentModel } from "./model";
import { buildInstructions, siteContext } from "./context";
import { brief, routeTools, slimSchema } from "./routing";

const SCOPES = ["seo:read", "seo:research", "seo:write"];
const PENDING = "agent_pending_actions";
export const MAX_STEPS = 12;
const RESULT_LIMIT = 6_000;

export type AgentEvent =
  | { type: "start"; model: string; provider: string; skills: string[] }
  | { type: "text"; text: string }
  | { type: "tool"; name: string; args: unknown }
  | { type: "result"; name: string; ok: boolean; summary: string }
  | { type: "approval"; id: string; tool: string; args: unknown; estimatedCostUsd?: number; note?: string }
  | { type: "error"; message: string }
  | { type: "done" };

type Json = Record<string, unknown>;

/** Removes `confirmed` from what the model sees: only a human click can set it. */
function modelSchema(schema: Json) {
  const properties = { ...((schema.properties as Json) ?? {}) };
  delete properties.confirmed;
  const required = Array.isArray(schema.required) ? schema.required.filter((key) => key !== "confirmed") : [];
  return { ...schema, properties, required };
}

export const truncateResult = (value: unknown) => {
  const text = JSON.stringify(value ?? null);
  return text.length > RESULT_LIMIT ? { truncated: true, note: "Result shortened; ask for a narrower page or fewer rows.", preview: text.slice(0, RESULT_LIMIT) } : value;
};

/** Executes one tool for the agent. Confirmation tools never run here; they create an approval instead. */
export async function agentCall(db: Db, userId: string, name: string, args: Json, emit: (event: AgentEvent) => void) {
  const safeArgs = { ...args };
  delete safeArgs.confirmed;
  const result = await runTool(db, userId, SCOPES, name, safeArgs, {});
  const pending = result && typeof result === "object" && (result as Json).confirmationRequired === true;
  if (pending || (CONFIRMATION_TOOLS.has(name) && !result)) {
    const id = randomUUID();
    await db.collection(PENDING).insertOne({ id, ownerId: userId, tool: name, args: safeArgs, createdAt: new Date() });
    const info = result as Json;
    emit({ type: "approval", id, tool: name, args: safeArgs, estimatedCostUsd: typeof info?.estimatedCostUsd === "number" ? info.estimatedCostUsd : undefined, note: typeof info?.note === "string" ? info.note : undefined });
    return { ...info, approvalRequired: true, note: "The user must approve this in the approval card shown in the chat. Do not call it again; wait for their approval." };
  }
  return result;
}

/** Runs a previously created approval with confirmed=true. Called only from the signed-in approval route. */
export async function runApproval(db: Db, userId: string, approvalId: string) {
  const doc = await db.collection(PENDING).findOneAndUpdate({ id: approvalId, ownerId: userId }, { $set: { consumedAt: new Date() } }, { returnDocument: "before" });
  if (!doc || doc.consumedAt) throw new Error("This approval was not found or was already used.");
  await db.collection(PENDING).deleteOne({ id: approvalId, ownerId: userId });
  const result = await runTool(db, userId, SCOPES, doc.tool as string, { ...(doc.args as Json), confirmed: true }, {});
  await db.collection("audit_logs").insertOne({ ownerId: userId, userId, actorId: userId, action: "agent.approval.executed", tool: doc.tool, createdAt: new Date() });
  return { tool: doc.tool as string, result };
}

function buildTools(db: Db, userId: string, message: string, emit: (event: AgentEvent) => void): ToolSet {
  const tools: ToolSet = {};
  for (const def of routeTools(message, TOOLS)) {
    tools[def.name] = tool({
      description: brief(def.description),
      inputSchema: jsonSchema<Json>(slimSchema(modelSchema(def.inputSchema as Json)) as never),
      execute: async (args) => {
        emit({ type: "tool", name: def.name, args });
        try {
          const result = await agentCall(db, userId, def.name, args, emit);
          emit({ type: "result", name: def.name, ok: true, summary: JSON.stringify(result).slice(0, 160) });
          return truncateResult(result);
        } catch (error) {
          const message = error instanceof Error ? error.message : "The tool failed.";
          emit({ type: "result", name: def.name, ok: false, summary: message.slice(0, 160) });
          return { error: message };
        }
      },
    });
  }
  return tools;
}

export type AgentRunInput = { db: Db; userId: string; domain?: string; message: string; history: { role: "user" | "assistant"; content: string }[]; model?: unknown; emit: (event: AgentEvent) => void; abortSignal?: AbortSignal };

export async function runAgent({ db, userId, domain, message, history, model: requested, emit, abortSignal }: AgentRunInput) {
  const site = domain ? await siteContext(db, userId, domain) : null;
  if (domain && !site) throw new Error("Website not found or this account does not have report access.");
  const { text: instructions, skillsUsed } = await buildInstructions(db, userId, site, message);
  const chosen = agentModel(requested);
  emit({ type: "start", model: chosen.id, provider: chosen.provider, skills: skillsUsed });
  const messages: ModelMessage[] = [...history.map((turn) => ({ role: turn.role, content: turn.content }) as ModelMessage), { role: "user", content: message }];
  let answer = "";
  const result = streamText({ model: chosen.model, instructions, messages, tools: buildTools(db, userId, message, emit), stopWhen: isStepCount(MAX_STEPS), temperature: 0.2, maxOutputTokens: 4000, maxRetries: 1, abortSignal });
  for await (const part of result.fullStream) {
    const p = part as { type: string; text?: string; delta?: string; error?: unknown };
    if (p.type === "text-delta") { const chunk = p.text ?? p.delta ?? ""; answer += chunk; emit({ type: "text", text: chunk }); }
    else if (p.type === "error") throw p.error instanceof Error ? p.error : new Error("The model request failed.");
  }
  emit({ type: "done" });
  return { answer, skills: skillsUsed, model: chosen.id };
}
