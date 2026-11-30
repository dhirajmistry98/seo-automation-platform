export type ReportSettings = { brand: string; frequency: "off" | "weekly" | "monthly"; email: boolean; alerts: boolean; rankDrop: number; healthDrop: number };
export const DEFAULT_REPORT_SETTINGS: ReportSettings = { brand: "SEO STUDIO", frequency: "off", email: false, alerts: false, rankDrop: 5, healthDrop: 10 };
export function parseReportSettings(value: Record<string, unknown>): ReportSettings | null {
  const brand = typeof value.brand === "string" ? value.brand.trim() : "";
  if (!brand || brand.length > 100 || /[\x00-\x1f]/.test(brand) || !["off", "weekly", "monthly"].includes(String(value.frequency))) return null;
  if (typeof value.email !== "boolean" || typeof value.alerts !== "boolean") return null;
  if (!Number.isInteger(value.rankDrop) || Number(value.rankDrop) < 1 || Number(value.rankDrop) > 100 || !Number.isInteger(value.healthDrop) || Number(value.healthDrop) < 1 || Number(value.healthDrop) > 100) return null;
  return { brand, frequency: value.frequency as ReportSettings["frequency"], email: value.email, alerts: value.alerts, rankDrop: Number(value.rankDrop), healthDrop: Number(value.healthDrop) };
}
export function nextReportAt(frequency: ReportSettings["frequency"], now: Date) {
  if (frequency === "off") return null;
  const result = new Date(now);
  if (frequency === "weekly") result.setUTCDate(result.getUTCDate() + 7);
  else { const day = result.getUTCDate(); result.setUTCDate(1); result.setUTCMonth(result.getUTCMonth() + 1); const last = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate(); result.setUTCDate(Math.min(day, last)); }
  return result;
}
