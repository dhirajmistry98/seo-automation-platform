"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type Preview = { desktop: string | null; mobile: string | null; capturedAt: string; source: string };

export function WebsitePreviews({ url }: { url: string }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const host = new URL(url).hostname;

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/public/website-preview", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }), signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error("Preview request failed.");
      return response.json() as Promise<Preview>;
    }).then((result) => {
      if (!result.desktop && !result.mobile) throw new Error("No images returned.");
      setPreview(result); setStatus("ready");
    }).catch(() => { if (!controller.signal.aborted) setStatus("unavailable"); });
    return () => controller.abort();
  }, [url]);

  const placeholder = status === "loading" ? "Capturing website image…" : "Preview unavailable for this site";
  return <div className="wg-site-previews" aria-label={`Desktop and mobile previews of ${host}`}>
    <div className="wg-desktop-frame"><div className="wg-browser-bar"><span aria-hidden="true">● ● ●</span><b>{host}</b></div>
      {preview?.desktop ? <Image src={preview.desktop} alt={`Desktop screenshot of ${host}`} width={1200} height={750} unoptimized /> : <div className="wg-preview-placeholder" role="status">{placeholder}</div>}
    </div>
    <div className="wg-mobile-frame"><div className="wg-phone-speaker" aria-hidden="true" />
      {preview?.mobile ? <Image src={preview.mobile} alt={`Mobile screenshot of ${host}`} width={390} height={790} unoptimized /> : <div className="wg-preview-placeholder" role="status">{placeholder}</div>}
    </div>
    {status === "ready" && <small className="wg-preview-source">Captured by {preview?.source} · {new Date(preview!.capturedAt).toLocaleDateString()}</small>}
    {status === "unavailable" && <small className="wg-preview-source">The SEO grade is complete; this website image could not be captured.</small>}
  </div>;
}
