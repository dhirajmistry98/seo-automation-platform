"use client";
import { useEffect, useState } from "react";

/** A saved time in the reader's own time zone. The server only knows UTC, so it says so until the browser takes over. */
function useLocalTime(value: string | null) {
  const format = (timeZone?: string) => (value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", ...(timeZone ? { timeZone, timeZoneName: "short" as const } : {}) }).format(new Date(value)) : "—");
  const [text, setText] = useState(() => format("UTC"));
  useEffect(() => { const timer = window.setTimeout(() => setText(format()), 0); return () => window.clearTimeout(timer); });
  return text;
}
export function LocalTime({ value }: { value: string | null }) { return <time dateTime={value ?? undefined} suppressHydrationWarning>{useLocalTime(value)}</time>; }
export function LocalTimeOption({ value, time }: { value: string; time: string | null }) { return <option value={value} suppressHydrationWarning>{useLocalTime(time)}</option>; }
