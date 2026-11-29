"use client";

import { useState, type ReactNode } from "react";
import { Check, CheckCircle2, Copy, Download, ExternalLink, LoaderCircle, ShieldCheck } from "lucide-react";
import { supportsDnsVerification } from "@/lib/seo/verification-file";

export type Verification = { token: string; verified: boolean; method?: string | null; recordName: string; recordValue: string; htmlMetaName: string; htmlMetaContent: string; htmlMetaTag: string; fileName: string; fileContent: string; filePath: string };
export type VerificationMethod = "dns_txt" | "html_meta" | "html_file";

const METHODS: { id: VerificationMethod; label: string; action: string }[] = [
  { id: "html_file", label: "HTML file", action: "Verify uploaded file" },
  { id: "html_meta", label: "HTML meta tag", action: "Verify meta tag" },
  { id: "dns_txt", label: "DNS record", action: "Verify DNS record" },
];

function CopyValue({ label, value }: { label: string; value?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    if (!value) return;
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  }
  return <div className="verify-value">
    <span>{label}</span>
    <code>{value ?? "Loading…"}</code>
    <button type="button" className="is-secondary" onClick={copy} disabled={!value} aria-label={`Copy ${label.toLowerCase()}`}>{copied ? <><Check size={13} aria-hidden="true" /> Copied</> : <><Copy size={13} aria-hidden="true" /> Copy</>}</button>
  </div>;
}

function Steps({ children }: { children: ReactNode[] }) {
  return <ol className="verify-steps">{children.map((step, index) => <li key={index}><span aria-hidden="true">{index + 1}</span><div>{step}</div></li>)}</ol>;
}

/** Walks the owner through one verification method at a time. */
export function VerificationBox({ domain, siteUrl, verification, checking, disabled, error, onVerify, onMethodChange }: { domain: string; siteUrl: string; verification: Verification | null; checking: boolean; disabled: boolean; error: string; onVerify: (method: VerificationMethod) => void; onMethodChange: () => void }) {
  const dns = supportsDnsVerification(domain);
  const [method, setMethod] = useState<VerificationMethod>("html_file");
  const methods = METHODS.filter((item) => dns || item.id !== "dns_txt");
  const fileUrl = verification && URL.canParse(verification.filePath, siteUrl) ? new URL(verification.filePath, siteUrl).href : "";

  function download() {
    if (!verification) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([verification.fileContent], { type: "text/html" }));
    link.download = verification.fileName; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return <div className="site-verification-box">
    <div className="site-control-heading"><ShieldCheck size={15} aria-hidden="true" /><strong>Verify ownership to enable a site crawl</strong></div>
    <div className="site-verification-methods" role="group" aria-label="Verification method">{methods.map((item) => <button type="button" key={item.id} aria-pressed={method === item.id} className={method === item.id ? "is-current" : ""} onClick={() => { setMethod(item.id); onMethodChange(); }}>{item.label}</button>)}</div>

    {method === "html_file" && <Steps>
      {[<><strong>Download your verification file</strong><button type="button" className="is-secondary" onClick={download} disabled={!verification}><Download size={14} aria-hidden="true" /> Download file</button></>,
        <><strong>Upload it to your website’s top folder</strong><p>Keep the file name and contents unchanged. The folder is often called <code>public_html</code>.</p></>,
        <><strong>Check that it opens, then verify</strong>{fileUrl ? <a href={fileUrl} target="_blank" rel="noopener noreferrer">{fileUrl} <ExternalLink size={12} aria-hidden="true" /></a> : <p>Loading…</p>}</>]}
    </Steps>}
    {method === "html_meta" && <Steps>
      {[<><strong>Copy this tag</strong><CopyValue label="Meta tag" value={verification?.htmlMetaTag} /></>,
        <><strong>Paste it into your homepage</strong><p>Place it inside the <code>&lt;head&gt;</code> section, publish the change, then verify.</p></>]}
    </Steps>}
    {method === "dns_txt" && <Steps>
      {[<><strong>Add a TXT record where your domain’s DNS is managed</strong><CopyValue label="Name" value={verification?.recordName} /><CopyValue label="Value" value={verification?.recordValue} /></>,
        <><strong>Wait a few minutes, then verify</strong><p>DNS changes can take longer to appear.</p></>]}
    </Steps>}

    {error && <p className="verify-error" role="alert">{error}</p>}
    <button type="button" onClick={() => onVerify(method)} disabled={disabled || !verification}>{checking ? <><LoaderCircle className="site-spin" size={14} aria-hidden="true" /> Checking website…</> : <><CheckCircle2 size={14} aria-hidden="true" /> {methods.find((item) => item.id === method)?.action}</>}</button>
    {!dns && <p className="verify-note">DNS verification is hidden because {domain} uses its hosting company’s domain.</p>}
  </div>;
}
