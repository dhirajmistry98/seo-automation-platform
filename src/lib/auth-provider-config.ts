/** Google must only be registered when its OAuth pair is complete.
 * Auth.js treats an incomplete registered OAuth provider as a configuration error,
 * which also blocks the independent email-code sign-in flow. */
export function hasGoogleAuthProvider(env: Record<string, string | undefined> = process.env) {
  return Boolean(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET);
}
