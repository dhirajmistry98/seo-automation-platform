/** Check ids look like "technical.redirect_chain". Anything else is dropped. */
const CHECK_ID = /^[a-z]+\.[a-z0-9_]{2,60}$/;
export const MAX_EXCLUDED_CHECKS = 100;

export function cleanExcludedChecks(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === "string" && CHECK_ID.test(id)))].slice(0, MAX_EXCLUDED_CHECKS).sort();
}
