import { readTextLimited } from "@/lib/security/request";

export type PreviewDevice = "desktop" | "mobile";

/** Only embed an image supplied by Lighthouse, never an arbitrary URL from its response. */
export function lighthouseScreenshot(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const report = value as { lighthouseResult?: { audits?: Record<string, { details?: { data?: unknown } }>; fullPageScreenshot?: { screenshot?: { data?: unknown } } } };
  const data = report.lighthouseResult?.audits?.["final-screenshot"]?.details?.data
    ?? report.lighthouseResult?.fullPageScreenshot?.screenshot?.data;
  return typeof data === "string" && /^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(data) && data.length <= 2_000_000 ? data : null;
}

/** PageSpeed runs a browser render, so this is an actual viewport capture of the audited URL. */
export async function captureWebsitePreview(url: string, device: PreviewDevice, fetcher: typeof fetch = fetch) {
  const endpoint = new URL("https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed");
  endpoint.searchParams.set("url", url);
  endpoint.searchParams.set("strategy", device);
  endpoint.searchParams.set("category", "performance");
  if (process.env.GOOGLE_PAGESPEED_API_KEY) endpoint.searchParams.set("key", process.env.GOOGLE_PAGESPEED_API_KEY);
  const response = await fetcher(endpoint, { redirect: "manual", signal: AbortSignal.timeout(75_000), cache: "no-store" });
  if (!response.ok) throw new Error(`PageSpeed answered ${response.status}.`);
  const text = await readTextLimited(response, 12_000_000);
  const image = lighthouseScreenshot(JSON.parse(text) as unknown);
  if (!image) throw new Error("PageSpeed did not return a website screenshot.");
  return image;
}
