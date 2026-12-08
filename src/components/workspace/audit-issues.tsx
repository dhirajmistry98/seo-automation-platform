"use client";

import Link from "next/link";
import { useState } from "react";
import type { IssueGroup, Severity } from "@/lib/seo/audit-overview";

const TABS: Array<{ id: Severity; label: string; one: string }> = [{ id: "critical", label: "Errors", one: "Error" }, { id: "warning", label: "Warnings", one: "Warning" }, { id: "notice", label: "Notices", one: "Notice" }];
const FALLBACK_FIX = "Review the affected pages, correct this issue, then run the audit again.";
const times = (count: number, word: string) => `${count.toLocaleString("en-IN")} ${word}${count === 1 ? "" : "s"}`;
const summary = (group: IssueGroup) => (group.count > group.pages.length ? `${times(group.count, "item")} on ${times(group.pages.length, "page")}` : times(group.pages.length, "page"));

/** Problems from one crawl by severity. Choosing one lists its pages and how to fix it. */
export function AuditIssues({ domain, auditId, groups, initialSeverity }: { domain: string; auditId: string; groups: IssueGroup[]; initialSeverity?: string }) {
  const [severity, setSeverity] = useState<Severity>(() => TABS.find((tab) => tab.id === initialSeverity)?.id ?? TABS.find((tab) => groups.some((group) => group.severity === tab.id))?.id ?? "critical");
  const [openRule, setOpenRule] = useState("");
  const [helpRule, setHelpRule] = useState("");
  const [shown, setShown] = useState(50);
  const open = groups.find((group) => group.ruleId === openRule);
  const listed = groups.filter((group) => group.severity === severity);
  const pageReport = (url: string) => `/dashboard/tools/audit/page-report?site=${encodeURIComponent(domain)}&audit=${encodeURIComponent(auditId)}&url=${encodeURIComponent(url)}`;

  if (open) return <div className="aud-issues">
    <button type="button" className="aud-issue-back" onClick={() => setOpenRule("")}>← All issues</button>
    <div className="aud-issue-title"><h4>{open.title}</h4><span className={`aud-sev is-${open.severity}`}>{TABS.find((tab) => tab.id === open.severity)?.one}</span><small>{summary(open)}</small></div>
    <div className="aud-issue-fix">{open.description && <p>{open.description}</p>}<p><strong>How to fix:</strong> {open.recommendation || FALLBACK_FIX}</p></div>
    <div className="aud-table-wrap"><table className="aud-table">
      <thead><tr><th>Page</th><th>What was found</th><th>Items</th></tr></thead>
      <tbody>{open.pages.slice(0, shown).map((page) => <tr key={page.url}>
        <td><a href={page.url} target="_blank" rel="noopener noreferrer">{page.url}</a><br /><Link href={pageReport(page.url)}>Page report</Link></td>
        <td>{page.evidence || "—"}</td>
        <td>{page.count}</td>
      </tr>)}</tbody>
    </table></div>
    {open.pages.length > shown && <button type="button" className="aud-issue-back" onClick={() => setShown(shown + 50)}>Show more pages ({open.pages.length - shown} left)</button>}
  </div>;

  return <div className="aud-issues">
    <div className="aud-issue-tabs" role="group" aria-label="Issue type">{TABS.map((tab) => <button type="button" key={tab.id} aria-pressed={severity === tab.id} onClick={() => setSeverity(tab.id)}>{tab.label} <b>{groups.filter((group) => group.severity === tab.id).length}</b></button>)}</div>
    {listed.length === 0 ? <p className="aud-sub">No {TABS.find((tab) => tab.id === severity)?.label.toLowerCase()} found in this crawl.</p> : <ul className="aud-issue-list">{listed.map((group) => <li key={group.ruleId}>
      <div>
        <button type="button" className="aud-issue-open" onClick={() => { setOpenRule(group.ruleId); setShown(50); }}><strong>{summary(group)}</strong> · {group.title}</button>
        <button type="button" className="aud-issue-help" aria-expanded={helpRule === group.ruleId} onClick={() => setHelpRule(helpRule === group.ruleId ? "" : group.ruleId)}>How to fix</button>
      </div>
      {helpRule === group.ruleId && <p className="aud-issue-fix">{group.recommendation || FALLBACK_FIX}</p>}
    </li>)}</ul>}
  </div>;
}
