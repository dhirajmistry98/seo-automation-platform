"use client";

import "./globals.css";
import { ErrorScreen, type ErrorScreenProps } from "@/components/ui/error-screen";

// Replaces the root layout when the layout itself fails, so it supplies its own html and body.
export default function GlobalError(props: ErrorScreenProps) {
  return (
    <html lang="en">
      <body>
        <title>Something went wrong | SEO Studio</title>
        <ErrorScreen {...props} homeHref="/" homeLabel="Go to home page" />
      </body>
    </html>
  );
}
