import Link from "next/link";
import { ArrowRight } from "lucide-react";

export const websiteAnchor = (domain: string) => `site-${domain}`;

/** Opens the Websites page at this website's verification box. */
export function VerifyOwnershipLink({ domain }: { domain: string }) {
  return <Link href={`/dashboard/websites#${websiteAnchor(domain)}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "inherit", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3 }}>Verify {domain} now <ArrowRight size={14} aria-hidden="true" /></Link>;
}
