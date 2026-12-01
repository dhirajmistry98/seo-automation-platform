"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { readJson } from "@/lib/read-json";
import type { VisitorReport, WidgetSettings } from "@/lib/lead-widget";

const tone = (score: number) => (score >= 80 ? "good" : score >= 60 ? "ok" : "bad");
const IMPACT = { high: "High priority", medium: "Medium priority", low: "Low priority" } as const;

function Ring({ score, grade, size }: { score: number; grade: string; size: number }) {
  const R = 44, C = 2 * Math.PI * R;
  return <svg className="aw-ring" data-tone={tone(score)} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`Grade ${grade}, ${score} out of 100`}>
    <circle cx="50" cy="50" r={R} className="aw-track" /><circle cx="50" cy="50" r={R} className="aw-value" strokeDasharray={`${(score / 100) * C} ${C}`} transform="rotate(-90 50 50)" />
    <text x="50" y="59" textAnchor="middle">{grade}</text>
  </svg>;
}

/** The free audit form: asks for details and consent, then shows the grade and what to fix. */
export function AuditWidget({ widgetId, settings }: { widgetId: string; settings: WidgetSettings }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<VisitorReport | null>(null);
  const root = useRef<HTMLElement>(null);

  // Tells the page that holds this frame how tall it needs to be, so there is no inner scrollbar.
  useEffect(() => {
    if (!root.current || window.parent === window) return;
    const send = () => window.parent.postMessage({ type: "seo-studio-height", id: widgetId, height: Math.ceil(root.current!.getBoundingClientRect().height) }, "*");
    const observer = new ResizeObserver(send);
    observer.observe(root.current); send();
    return () => observer.disconnect();
  }, [widgetId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/public/widget/${widgetId}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.get("name"), email: form.get("email"), website: form.get("website"), company: form.get("company"), consent: form.get("consent") === "on" }),
      });
      const data = await readJson(response);
      if (!response.ok) setError(data.error || "The report could not be created.");
      else setReport(data as unknown as VisitorReport);
    } catch { setError("Could not reach the server. Please try again."); }
    finally { setBusy(false); }
  }

  return <main ref={root} className="aw" style={{ "--aw-accent": settings.color } as CSSProperties}>
    {!report ? <>
      <h1>Free website audit</h1>
      <p className="aw-lead">Get your website’s grade and a list of what to fix. It takes about a minute.</p>
      <form onSubmit={submit}>
        <label>Your website<input name="website" placeholder="example.com" required maxLength={2048} autoComplete="url" inputMode="url" /></label>
        <label>Your name<input name="name" required maxLength={80} autoComplete="name" /></label>
        <label>Your email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
        <div className="aw-trap" aria-hidden="true"><label>Company<input name="company" tabIndex={-1} autoComplete="off" /></label></div>
        <label className="aw-consent"><input name="consent" type="checkbox" required /><span>I agree that {settings.brandName} may store my name, email and website, and contact me about this report.</span></label>
        {error && <p className="aw-error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? "Checking your website…" : "Get my free audit"}</button>
      </form>
    </> : <section aria-live="polite">
      <h1>Audit results for {report.domain}</h1>
      <div className="aw-hero"><Ring score={report.score} grade={report.grade} size={130} /><div><h2>{report.score >= 85 ? "Your website is in good shape" : report.score >= 65 ? "Your website could be better" : "Your website needs work"}</h2><p>{report.improvements} recommended {report.improvements === 1 ? "improvement" : "improvements"} · {report.pages} {report.pages === 1 ? "page" : "pages"} checked</p></div></div>
      <ul className="aw-cats">{report.categories.map((item) => <li key={item.name}><Ring score={item.score} grade={item.grade} size={58} /><span>{item.name}</span></li>)}</ul>
      {report.issues.length > 0 && <><h2>What to fix first</h2><ol className="aw-issues">{report.issues.map((issue) => <li key={issue.name}>
        <div><span className="aw-impact" data-impact={issue.impact}>{IMPACT[issue.impact]}</span><strong>{issue.name}</strong></div>
        <p>{issue.why}</p><ul>{issue.fix.map((step) => <li key={step}>{step}</li>)}</ul>
      </li>)}</ol></>}
      {settings.ctaUrl && <a className="aw-cta" href={settings.ctaUrl} target="_blank" rel="noopener noreferrer">{settings.ctaLabel}</a>}
      <p className="aw-small">Grades come from the HTML of up to three pages. They do not measure rankings or traffic.</p>
    </section>}
  </main>;
}
