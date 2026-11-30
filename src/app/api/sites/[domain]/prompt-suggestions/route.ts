import { guardSitePost, failure, noStore } from "@/lib/security/site-request";
import { suggestQuestions } from "@/lib/ai/gemini-visibility";

export const maxDuration = 30;
type Context = { params: Promise<{ domain: string }> };

export async function POST(request: Request, context: Context) {
  const guard = await guardSitePost<object>(request, context.params, { permission: "research.run", bucket: "prompt-suggestions", limit: 5 });
  if (guard.response) return guard.response;
  const { website, domain } = guard;
  const brand = typeof website.name === "string" && website.name.trim() ? website.name.trim().slice(0, 100) : domain;
  const keywords = Array.isArray(website.primaryKeywords) ? website.primaryKeywords.filter((k: unknown): k is string => typeof k === "string") : [];
  try {
    const questions = await suggestQuestions(brand, typeof website.businessCategory === "string" ? website.businessCategory : "", keywords);
    return questions.length ? Response.json({ questions }, { headers: noStore }) : failure("Gemini could not suggest questions right now. Please try again shortly.", 502);
  } catch (error) {
    if (error instanceof Error && error.message === "not-configured") return failure("Gemini is not configured yet.", 503);
    return failure("Suggestions are unavailable right now.", 502);
  }
}
