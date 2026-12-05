/**
 * Sends one Google Analytics / Tag Manager event from the browser. No personal data is passed.
 * The Google tag loads after the page, so an early event waits briefly for it.
 */
export function trackEvent(name: "free_seo_check" | "sign_up" | "start_free_audit", attempt = 0) {
  if (typeof window === "undefined") return;
  const target = window as unknown as { gtag?: (...args: unknown[]) => void; dataLayer?: unknown[]; google_tag_manager?: unknown };
  if (target.gtag) { target.gtag("event", name); return; }
  if (target.google_tag_manager && target.dataLayer) { target.dataLayer.push({ event: name }); return; }
  if (attempt < 10) window.setTimeout(() => trackEvent(name, attempt + 1), 500);
}

const NEW_ACCOUNT_MINUTES = 15;
/** A MongoDB id begins with the time it was created, so a new account needs no extra database read. */
export function isNewAccount(userId: string, now = Date.now()) {
  if (!/^[a-f0-9]{24}$/i.test(userId)) return false;
  const age = now - Number.parseInt(userId.slice(0, 8), 16) * 1000;
  return age >= -60_000 && age <= NEW_ACCOUNT_MINUTES * 60_000;
}
