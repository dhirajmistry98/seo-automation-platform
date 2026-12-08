"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { readJson } from "@/lib/read-json";

type State = "checking" | "working" | "not-connected" | "no-property" | "failed" | "empty" | "prompt" | "complete";

/**
 * An explicit first run saves Search Console data; stale saved reports refresh on return.
 * Rendered where a page has no Search Console data, or where the saved data is old.
 */
export function SearchConsoleAutoSync({ domain, refreshing = false, refreshKey = "first-run", canConnect = false }: { domain: string; refreshing?: boolean; refreshKey?: string; canConnect?: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<State>(refreshing ? "checking" : "prompt");
  const [message, setMessage] = useState("");
  const [others, setOthers] = useState<string[]>([]);
  const attemptedKey = useRef("");
  const base = `/api/sites/${encodeURIComponent(domain)}/search-console`;
  const connectHref = `/api/integrations/google/search_console/authorize?domain=${encodeURIComponent(domain)}`;

  const sync = useCallback(async () => {
    setState("working"); setMessage("");
    try {
      const statusResponse = await fetch(`/api/integrations/google/status?domain=${encodeURIComponent(domain)}`, { cache: "no-store" });
      const status = await readJson(statusResponse);
      const connected = ((status.services || []) as Array<{ service: string; status: string }>).some((item) => item.service === "search_console" && item.status === "connected");
      if (!connected) { setState("not-connected"); return; }
      const listResponse = await fetch(base, { cache: "no-store" });
      const list = await readJson(listResponse);
      if (!listResponse.ok) throw new Error(typeof list.error === "string" ? list.error : "Could not list Search Console properties.");
      const property = ((list.properties || []) as Array<{ siteUrl: string }>)[0]?.siteUrl;
      if (!property) { setOthers((list.otherProperties || []) as string[]); setState("no-property"); return; }
      const endDate = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
      const startDate = new Date(Date.now() - 92 * 86_400_000).toISOString().slice(0, 10);
      const requestReport = async (body: Record<string, unknown>) => {
        const response = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ property, ...body }) });
        const report = await readJson(response);
        if (!response.ok) throw new Error(typeof report.error === "string" ? report.error : "Could not load the Search Console report.");
        return report.report as { rowCount?: number } | undefined;
      };
      // The overview needs both its query cards and its daily trend, both for all countries.
      const [queryReport, dailyReport] = await Promise.all([
        requestReport({ dimension: "query" }),
        requestReport({ dimension: "date", startDate, endDate, compare: false }),
      ]);
      if (!queryReport?.rowCount && !dailyReport?.rowCount) { setState("empty"); return; }
      setState("complete");
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load Search Console data."); setState("failed"); }
  }, [base, domain, router]);

  useEffect(() => {
    // Keep first-run behavior explicit. Automatic refresh is only for reports
    // that the user has already asked us to load and save.
    if (!refreshing) return;
    let tried = false;
    // Retry once when the latest available reporting date advances, including
    // while the dashboard stays open across midnight.
    const key = `gsc-sync:${domain}:${refreshKey}`;
    if (attemptedKey.current === key) return;
    attemptedKey.current = key;
    try { tried = sessionStorage.getItem(key) === "1"; sessionStorage.setItem(key, "1"); } catch {}
    // Already refreshed once this session. Google simply has no newer day yet (it publishes 2-3 days late),
    // so stay quiet instead of reporting a failure; the next visit or the daily job will pick it up.
    if (tried) return;
    const timer = window.setTimeout(() => void sync(), 0);
    return () => window.clearTimeout(timer);
  }, [domain, refreshKey, refreshing, sync]);

  if (state === "checking") return null;
  return <div className="gsc-sync" role="status">
    {state === "working" && <p>{refreshing ? "Getting the latest figures from Search Console…" : "Loading your Search Console data…"}</p>}
    {state === "prompt" && <><p>No Search Console report has been saved yet. Run it once to save search data for this website.</p><button type="button" onClick={() => void sync()}>Run first Search Console report</button></>}
    {state === "complete" && <p>Search Console data saved. Refreshing your dashboard…</p>}
    {state === "not-connected" && <p>Search Console is not connected for this site. {canConnect ? <a href={connectHref}>Connect Search Console</a> : <Link href="/dashboard/integrations">Ask an integration manager to connect</Link>}</p>}
    {state === "no-property" && <p>The connected Google account has no Search Console property for {domain}.{others.length > 0 && <> It can see: {others.slice(0, 5).join(", ")}.</>} {canConnect ? <a href={connectHref}>Reconnect with another account</a> : <Link href="/dashboard/integrations">Ask an integration manager to reconnect</Link>}</p>}
    {state === "empty" && <p>Search Console is connected, but Google has no search data for {domain} yet. New or low-traffic sites can take a few days.</p>}
    {state === "failed" && <><p>{message}</p>{message.includes("Reconnect Search Console to continue.")
      ? canConnect ? <a href={connectHref}>Reconnect Search Console</a> : <Link href="/dashboard/integrations">Reconnect Search Console</Link>
      : <button type="button" onClick={() => void sync()}>Try again</button>}</>}
  </div>;
}
