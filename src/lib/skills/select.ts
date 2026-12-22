/** Ranks skills for a request by matching its words against skill names and descriptions. */
const STOP = new Set(["the", "and", "for", "with", "that", "this", "from", "your", "you", "are", "use", "when", "can", "how", "what", "which", "into", "any", "all", "our", "have", "has", "was", "not", "but", "its", "about", "need", "needs"]);
const tokens = (text: string) => [...new Set(text.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/[\s-]+/).filter((word) => word.length > 2 && !STOP.has(word)).map((word) => word.replace(/(ing|ed|es|s)$/, "") || word))];

export type Rankable = { name: string; description: string };

export function rankSkills<T extends Rankable>(skills: T[], query: string, limit = 5): (T & { score: number })[] {
  const wanted = tokens(query);
  if (!wanted.length) return [];
  return skills.map((skill) => {
    const nameTokens = new Set(tokens(skill.name));
    const descTokens = new Set(tokens(skill.description));
    let score = 0;
    for (const word of wanted) { if (nameTokens.has(word)) score += 3; else if (descTokens.has(word)) score += 1; }
    return { ...skill, score };
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, limit);
}
