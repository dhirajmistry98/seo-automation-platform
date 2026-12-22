import { NextResponse } from "next/server";
import { guard, noStore } from "@/lib/agent/http";
import { agentAvailable, GROQ_MODELS, groqConfigured, agentModelId } from "@/lib/agent/model";
import { workerConfigured } from "@/lib/agent/jobs";
import { SITE_TEST_SUITES } from "@/lib/agent/jobs";

export async function GET(request: Request) {
  const g = await guard(request, "config");
  if ("response" in g) return g.response;
  return NextResponse.json({ available: agentAvailable(), provider: groqConfigured() ? "groq" : "fallback", models: GROQ_MODELS, defaultModel: agentModelId(), worker: workerConfigured(), siteTestSuites: SITE_TEST_SUITES }, { headers: noStore });
}
