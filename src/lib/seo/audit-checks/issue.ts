import type { SeoIssue } from "../audit.ts";

/** Builds one finding. Shared by every check file so findings look the same everywhere. */
export const issue = (ruleId: string, title: string, severity: SeoIssue["severity"], description: string, recommendation: string, evidence: string): SeoIssue =>
  ({ ruleId, title, severity, description, recommendation, evidence });

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export const tagAttr = (tag: string, name: string) => {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : null;
};
