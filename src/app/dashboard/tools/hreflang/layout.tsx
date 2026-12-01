import type { ReactNode } from "react";
import { requireUser } from "@/lib/require-user";

export const instant = false;

export default async function Layout({ children }: { children: ReactNode }) {
  await requireUser();
  return children;
}
