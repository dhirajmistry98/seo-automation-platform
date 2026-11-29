"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export type ErrorScreenProps = { error: unknown; retry: () => void };

export function ErrorScreen({ error, retry, homeHref, homeLabel }: ErrorScreenProps & { homeHref: string; homeLabel: string }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  // Server errors carry only a reference code in production; show it so a report can be matched to the logs.
  const reference = error instanceof Error && "digest" in error ? String(error.digest) : "";

  return (
    <main role="alert" style={{ display: "grid", gap: 14, justifyItems: "center", alignContent: "center", minHeight: "60vh", padding: 24, textAlign: "center" }}>
      <h1 style={{ fontSize: 24, fontWeight: 700 }}>Something went wrong</h1>
      <p style={{ maxWidth: 420 }}>This page could not load. Try again. If it keeps happening, come back in a few minutes.</p>
      {reference ? <p style={{ fontSize: 12 }}>Error reference: {reference}</p> : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
        <button type="button" className="button-primary" onClick={() => retry()}>Try again</button>
        {/* A full page load clears whatever state caused the error. */}
        <a className="button-secondary" style={{ border: "1px solid currentColor" }} href={homeHref}>{homeLabel}</a>
      </div>
    </main>
  );
}
