/**
 * Google returns rows ordered by clicks only, so the many rows with equal clicks arrive in no useful order.
 * "Top" always means: most clicks, then most impressions (or the reverse when impressions are asked for).
 */
export function sortByTraffic<T extends { clicks?: unknown; impressions?: unknown }>(rows: T[], by: "clicks" | "impressions" = "clicks"): T[] {
  const other = by === "clicks" ? "impressions" : "clicks";
  return [...rows].sort((a, b) => (Number(b[by]) || 0) - (Number(a[by]) || 0) || (Number(b[other]) || 0) - (Number(a[other]) || 0));
}
