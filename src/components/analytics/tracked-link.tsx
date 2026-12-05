"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { trackEvent } from "@/lib/analytics-events";

type TrackedLinkProps = {
  href: string;
  className?: string;
  label: string;
  eventName: Parameters<typeof trackEvent>[0];
  children: ReactNode;
};

export function TrackedLink({ href, className, label, eventName, children }: TrackedLinkProps) {
  return (
    <Link href={href} className={className} aria-label={label} onClick={() => trackEvent(eventName)}>
      {children}
    </Link>
  );
}
