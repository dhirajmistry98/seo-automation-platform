"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { readJson } from "@/lib/read-json";

const STALE = 24 * 60 * 60 * 1000;

/** Runs a job once per browser session for the given key. */
function firstTime(key: string) {
  try { if (sessionStorage.getItem(key)) return false; sessionStorage.setItem(key, "1"); } catch {}
  return true;
}

/** Says when the Search Console figures were last read, and reads them again when asked or when a day old. */
export function DomainRefresh({ domain, syncedAt, hasSearch }: { domain: string; syncedAt: string | null; hasSearch: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [when, setWhen] = useState("");

  const refresh = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/search-history`, { method: "POST" });
      const body = await readJson(response);
      if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "Search Console could not be read.");
      router.refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Search Console could not be read."); }
    setBusy(false);
  }, [domain, router]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWhen(syncedAt ? new Date(syncedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
      // Only refresh on its own for a website that already has search data, and once per saved copy.
      if (!hasSearch || (syncedAt && Date.now() - Date.parse(syncedAt) < STALE)) return;
      if (firstTime(`domain-sync:${domain}:${syncedAt ?? "never"}`)) void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [domain, hasSearch, refresh, syncedAt]);

  return <div className="dom-refresh" role="status">
    <span>{busy ? "Getting the latest figures from Search Console…" : when ? `Search Console data read ${when}. Google publishes it 2–3 days late.` : syncedAt ? "" : "Search Console details have not been read yet."}</span>
    <button type="button" onClick={() => void refresh()} disabled={busy}>{busy ? "Refreshing…" : "Refresh data"}</button>
    {error && <p className="gin-error">{error}</p>}
  </div>;
}

/** Saves a changed Authority Index, so the other screens show the same number as this one. */
export function SaveAuthority({ domain, score }: { domain: string; score: number }) {
  useEffect(() => {
    if (!firstTime(`authority:${domain}:${score}`)) return;
    void fetch(`/api/sites/${encodeURIComponent(domain)}/authority`, { method: "POST" }).catch(() => {});
  }, [domain, score]);
  return null;
}
