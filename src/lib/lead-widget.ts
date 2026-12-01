/** Rules for the embeddable audit widget and its leads. Pure functions, shared by the pages and the API routes. */
import { randomBytes } from "node:crypto";
import type { SiteGrade } from "./seo/grade-server";

export type WidgetSettings = { brandName: string; color: string; ctaLabel: string; ctaUrl: string };
export const DEFAULT_SETTINGS: WidgetSettings = { brandName: "", color: "#ff6a00", ctaLabel: "Get help fixing these", ctaUrl: "" };

/** 128 random bits, URL-safe. The id is public in the embed code, so it only has to be unguessable, not secret. */
export const newWidgetId = () => randomBytes(16).toString("base64url");
export const isWidgetId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{22}$/.test(value);

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

export function parseSettings(input: unknown): { ok: true; value: WidgetSettings } | { ok: false; error: string } {
  const body = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const brandName = text(body.brandName, 60);
  if (!brandName) return { ok: false, error: "Enter the name your visitors will see." };
  const color = typeof body.color === "string" ? body.color.trim() : "";
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return { ok: false, error: "Choose a colour." };
  const ctaLabel = text(body.ctaLabel, 40) || DEFAULT_SETTINGS.ctaLabel;
  const rawUrl = text(body.ctaUrl, 300);
  let ctaUrl = "";
  if (rawUrl) {
    try {
      const url = new URL(rawUrl);
      // A button on a page we do not control must not run code, so only web addresses and mail links are allowed.
      if (!["https:", "mailto:"].includes(url.protocol) || url.username || url.password) throw new Error("scheme");
      ctaUrl = url.href;
    } catch { return { ok: false, error: "The button address must start with https:// or mailto:." }; }
  }
  return { ok: true, value: { brandName, color: color.toLowerCase(), ctaLabel, ctaUrl } };
}

export type LeadInput = { name: string; email: string; website: string; consent: true };
export function parseLead(input: unknown): { ok: true; value: Omit<LeadInput, "website"> & { website: unknown } } | { ok: false; error: string } {
  const body = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const name = text(body.name, 80);
  const email = text(body.email, 254).toLowerCase();
  if (!name) return { ok: false, error: "Enter your name." };
  if (!/^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[^\s@<>"',;:\\]{2,}$/.test(email)) return { ok: false, error: "Enter a valid email address." };
  if (body.consent !== true) return { ok: false, error: "Please tick the box to agree before we run the report." };
  return { ok: true, value: { name, email, website: body.website, consent: true } };
}

/** A spreadsheet runs text that starts with these characters as a formula, so they are neutralised. */
export function csvCell(value: unknown) {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
export const leadsCsv = (leads: Array<{ createdAt: Date | string; name: string; email: string; website: string; grade: string; score: number }>) =>
  ["Date,Name,Email,Website,Grade,Score", ...leads.map((lead) => [new Date(lead.createdAt).toISOString(), lead.name, lead.email, lead.website, lead.grade, lead.score].map(csvCell).join(","))].join("\r\n");

/** What a visitor is shown: the grade, category grades and the main problems with how to fix them. No page code. */
export function visitorReport(report: SiteGrade) {
  return {
    domain: report.domain, score: report.score, grade: report.grade, pages: report.pages.length, improvements: report.issues.length,
    categories: report.categories.map(({ name, score, grade }) => ({ name, score, grade })),
    issues: report.issues.slice(0, 6).map((issue) => ({ name: issue.name, impact: issue.impact, why: issue.why, fix: issue.fix.slice(0, 3), pages: issue.failures.length })),
    social: report.social.count,
  };
}
export type VisitorReport = ReturnType<typeof visitorReport>;
