import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";

/** The dashboard layout also serves signed-out visitors (for invitation links), so each private page must check. */
export async function requireUser() {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
}
