"use client";

import { useEffect, useRef } from "react";

export const DAILY_REPORT_REFRESH_MS = 24 * 60 * 60 * 1_000;
export const WEEKLY_REPORT_REFRESH_MS = 7 * DAILY_REPORT_REFRESH_MS;

/** Refresh saved reports when they exceed their freshness window or their date window becomes stale. */
export function useSavedReportAutoRefresh(
  generatedAt: string | Date | null | undefined,
  refresh: () => Promise<unknown>,
  refreshAfterMs = DAILY_REPORT_REFRESH_MS,
  needsRefresh?: () => boolean,
) {
  const refreshRef = useRef(refresh);
  const lastAttemptAt = useRef(0);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (!generatedAt && !needsRefresh) return;
    const timestamp = generatedAt instanceof Date ? generatedAt.getTime() : generatedAt ? Date.parse(generatedAt) : NaN;
    const isStale = () => Boolean(needsRefresh?.()) || !Number.isFinite(timestamp) || Date.now() - timestamp >= refreshAfterMs;
    // A date-based stale check can become true while this component is open,
    // so keep its visibility/focus checks active even before the date rolls.
    if (!isStale() && !needsRefresh) return;

    const maybeRefresh = () => {
      if (!isStale() || document.visibilityState === "hidden" || Date.now() - lastAttemptAt.current < 30 * 60 * 1_000) return;
      lastAttemptAt.current = Date.now();
      void refreshRef.current().catch(() => undefined);
    };

    maybeRefresh();
    window.addEventListener("focus", maybeRefresh);
    document.addEventListener("visibilitychange", maybeRefresh);
    const timer = window.setInterval(maybeRefresh, 15 * 60 * 1_000);
    return () => {
      window.removeEventListener("focus", maybeRefresh);
      document.removeEventListener("visibilitychange", maybeRefresh);
      window.clearInterval(timer);
    };
  }, [generatedAt, refreshAfterMs, needsRefresh]);
}
