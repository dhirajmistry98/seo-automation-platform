/** What to tell the user when a Google connection does not finish. Keys are the `integration` values the callback sends. */
const MESSAGES: Record<string, string> = {
  permission_not_granted: "Google did not give permission to read that data. Connect again and tick the box for it on Google’s screen before choosing Continue.",
  access_denied: "Google did not allow access. If Google showed “Access blocked” or “has not completed verification”, this account is not yet allowed to use the app: contact support with the email address you used.",
  cancelled: "The connection was cancelled on Google’s screen. Choose Connect to try again.",
  invalid_state: "That connection request expired or was started in another sign-in. Stay signed in here and choose Connect again, finishing within 10 minutes.",
  session_required: "You were signed out before Google returned. Sign in, then choose Connect again.",
  token_exchange_failed: "Google did not complete the connection. Choose Connect to try again.",
  missing_refresh_token: "Google did not return long-term access. Remove this app under your Google Account’s third-party access, then connect again.",
  admin_policy: "Your organisation’s Google administrator blocks this app. Ask them to allow it, or use another Google account.",
};

export function googleConnectMessage(reason: string) {
  return MESSAGES[reason] ?? "The Google connection could not finish. Choose Connect to try again, and contact support if it keeps happening.";
}

/** Turns Google's `error` value on the return address into one of our reasons. */
export function googleReturnReason(error: string | null) {
  if (!error) return "missing_code";
  if (error === "access_denied") return "access_denied";
  if (/admin_policy|org_internal|disallowed_useragent/i.test(error)) return "admin_policy";
  return "cancelled";
}
