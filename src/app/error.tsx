"use client";

import { ErrorScreen, type ErrorScreenProps } from "@/components/ui/error-screen";

export default function RootError(props: ErrorScreenProps) {
  return <ErrorScreen {...props} homeHref="/" homeLabel="Go to home page" />;
}
