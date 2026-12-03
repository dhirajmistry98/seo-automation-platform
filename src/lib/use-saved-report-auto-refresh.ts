"use client";

import { useEffect, useRef } from "react";

export const DAILY_REPORT_REFRESH_MS = 24 * 60 * 60 * 1_000;
export const WEEKLY_REPORT_REFRESH_MS = 7 * DAILY_REPORT_REFRESH_MS;

/** Refresh a saved report after it ages past its provider-specific freshness window. */
export function useSavedReportAutoRefresh(
  generatedAt: string | Date | null | undefined,
  refresh: () => Promise<unknown>,
  refreshAfterMs = DAILY_REPORT_REFRESH_MS,
) {
  const refreshRef = useRef(refresh);
  const lastAttemptAt = useRef(0);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (!generatedAt) return;
    const timestamp = generatedAt instanceof Date ? generatedAt.getTime() : Date.parse(generatedAt);
    if (Number.isFinite(timestamp) && Date.now() - timestamp < refreshAfterMs) return;

    const maybeRefresh = () => {
      if (document.visibilityState === "hidden" || Date.now() - lastAttemptAt.current < 30 * 60 * 1_000) return;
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
  }, [generatedAt, refreshAfterMs]);
}
