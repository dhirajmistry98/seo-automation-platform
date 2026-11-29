"use client";

import { ErrorScreen, type ErrorScreenProps } from "@/components/ui/error-screen";

// Keeps the sidebar and header in place when one dashboard page fails.
export default function DashboardError(props: ErrorScreenProps) {
  return <ErrorScreen {...props} homeHref="/dashboard" homeLabel="Go to overview" />;
}
