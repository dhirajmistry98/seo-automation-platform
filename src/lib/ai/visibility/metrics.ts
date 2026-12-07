export type MentionSummary = { engine: string; label: string; asked: number; answered: number; mentioned: number; cited: number };
export type MentionRun = {
  websiteDomain: string;
  brand: string;
  summary: MentionSummary[];
  results?: Array<{ engine: string; question: string; answered: boolean }>;
};

export function observedMentions(summary: MentionSummary[]) {
  return summary.reduce((total, row) => ({
    answered: total.answered + row.answered,
    mentioned: total.mentioned + row.mentioned,
    cited: total.cited + row.cited,
  }), { answered: 0, mentioned: 0, cited: 0 });
}

/** Compare counts only when both runs asked the same engine/question pairs and every request answered. */
export function comparableMentionChange(latest: MentionRun, previous: MentionRun): number | null {
  if (latest.websiteDomain !== previous.websiteDomain || latest.brand !== previous.brand) return null;
  const keys = (run: MentionRun) => run.results?.map((row) => `${row.engine}\u0000${row.question}`).sort();
  const currentKeys = keys(latest), priorKeys = keys(previous);
  if (!currentKeys?.length || !priorKeys || currentKeys.length !== priorKeys.length || currentKeys.some((key, index) => key !== priorKeys[index])) return null;
  if (latest.results?.some((row) => !row.answered) || previous.results?.some((row) => !row.answered)) return null;
  const current = observedMentions(latest.summary), prior = observedMentions(previous.summary);
  if (current.answered !== prior.answered || prior.mentioned === 0) return null;
  return Math.round(((current.mentioned - prior.mentioned) / prior.mentioned) * 10_000) / 100;
}
