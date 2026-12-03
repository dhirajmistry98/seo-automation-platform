"use client";

import { useEffect } from "react";
import { trackEvent } from "@/lib/analytics-events";

const KEY = "seo-studio-signup-counted";

/** Counts a new account once per browser, for email and Google sign-ups alike. */
export function SignupEvent() {
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY)) return;
      localStorage.setItem(KEY, "1");
    } catch { return; }
    trackEvent("sign_up");
  }, []);
  return null;
}
