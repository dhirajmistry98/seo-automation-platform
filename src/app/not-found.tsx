import Link from "next/link";

export default function NotFound() {
  return <main style={{ minHeight: "70vh", display: "grid", placeContent: "center", gap: 12, textAlign: "center", padding: 24 }}>
    <h1 style={{ margin: 0, fontSize: 28 }}>Page not found</h1>
    <p style={{ margin: 0 }}>This address does not exist, or you do not have access to it.</p>
    <p style={{ margin: 0 }}><Link href="/dashboard" style={{ textDecoration: "underline" }}>Go to your dashboard</Link> · <Link href="/" style={{ textDecoration: "underline" }}>Home page</Link></p>
  </main>;
}
