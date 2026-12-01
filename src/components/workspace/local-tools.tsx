"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CopyPrompt } from "@/components/workspace/copy-prompt";
import { readJson } from "@/lib/read-json";
import { BUSINESS_TYPES, WEEK, localBusinessMarkup, reviewLink, reviewMessage, type MarkupInput } from "@/lib/seo/local-tools";

const toolsUrl = (domain: string) => `/api/sites/${encodeURIComponent(domain)}/local-seo/tools`;

function useTool(domain: string) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function send<T>(body: Record<string, unknown>): Promise<T | null> {
    setBusy(true); setError("");
    try {
      const response = await fetch(toolsUrl(domain), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "That did not work. Please try again.");
      return data as T;
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not reach the server."); return null; }
    finally { setBusy(false); }
  }
  return { busy, error, setError, send };
}
const Problem = ({ text }: { text: string }) => (text ? <p role="alert" className="gin-error">{text}</p> : null);

type Listing = { url: string; status: "checked" | "unreachable"; visible: { name: boolean; address: boolean; phone: boolean } | null; checkedAt: string };

export function ListingChecker({ domain }: { domain: string }) {
  const { busy, error, setError, send } = useTool(domain);
  const [rows, setRows] = useState<Listing[]>([]), [url, setUrl] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch(toolsUrl(domain), { signal: controller.signal }).then(async (response) => { const data = await readJson(response); if (!response.ok) throw new Error(data.error || "Could not load your listings."); setRows(data.listings); })
      .catch((caught) => { if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Could not load your listings."); });
    return () => controller.abort();
  }, [domain, setError]);

  async function check(target: string) {
    const data = await send<{ listing: Listing }>({ action: "listing-check", url: target });
    if (data) { setRows((current) => [data.listing, ...current.filter((row) => row.url !== data.listing.url)]); setUrl(""); }
  }
  async function remove(target: string) { if (await send({ action: "listing-remove", url: target })) setRows((current) => current.filter((row) => row.url !== target)); }
  const mark = (row: Listing, key: "name" | "address" | "phone") => (row.visible ? <em className={row.visible[key] ? "is-up" : "is-down"}>{row.visible[key] ? "Matches" : "Not found"}</em> : <em>—</em>);

  return <section className="workspace-panel gin" aria-label="Listing checker">
    <p className="gin-empty">Paste the address of your business on a directory or social page. We open it now and look for the name, address and phone saved in your Business check.</p>
    <form className="gin-filters" onSubmit={(event: FormEvent) => { event.preventDefault(); void check(url); }}>
      <label className="is-long">Listing page address<input type="url" required maxLength={500} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.example-directory.com/your-business" /></label>
      <button type="submit" disabled={busy}>{busy ? "Checking…" : "Check listing"}</button>
    </form>
    <Problem text={error} />
    {rows.length > 0 ? <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Listing</th><th>Name</th><th>Address</th><th>Phone</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
      {rows.map((row) => <tr key={row.url}><td><a href={row.url} target="_blank" rel="noopener noreferrer">{row.url}</a>{row.status === "unreachable" && <><br /><small>Could not be read. Some sites block automatic checks, so look at it yourself.</small></>}</td><td>{mark(row, "name")}</td><td>{mark(row, "address")}</td><td>{mark(row, "phone")}</td>
        <td className="kwl-actions"><button type="button" disabled={busy} onClick={() => void check(row.url)}>Recheck</button><button type="button" disabled={busy} onClick={() => void remove(row.url)}>Remove</button></td></tr>)}
    </tbody></table></div> : <div className="gin-start"><strong>No listings checked yet</strong><p>Add the first page where your business is listed.</p></div>}
  </section>;
}

export function ReviewTools({ domain, business }: { domain: string; business: string }) {
  const { busy, error, send } = useTool(domain);
  const [placeId, setPlaceId] = useState(""), [review, setReview] = useState(""), [rating, setRating] = useState(5), [reply, setReply] = useState("");
  const link = reviewLink(placeId);
  async function draft(event: FormEvent) {
    event.preventDefault(); setReply("");
    const data = await send<{ reply: string }>({ action: "reply", review, rating });
    if (data) setReply(data.reply);
  }
  return <section className="workspace-panel gin" aria-label="Review tools">
    <h3>1. Ask customers for a review</h3>
    <p className="gin-empty">Find your ID with Google’s <a href="https://developers.google.com/maps/documentation/places/web-service/place-id" target="_blank" rel="noopener noreferrer">Place ID finder</a>, then paste it here. Ask every customer the same way, and never offer rewards for reviews.</p>
    <div className="gin-filters"><label className="is-long">Google Place ID<input value={placeId} maxLength={255} onChange={(e) => setPlaceId(e.target.value)} placeholder="ChIJ…" /></label></div>
    {placeId.trim() && !link && <p className="gin-error">That does not look like a Place ID.</p>}
    {link && <><p><a href={link} target="_blank" rel="noopener noreferrer">{link}</a></p><CopyPrompt text={reviewMessage(business, link)} /></>}
    <h3>2. Draft a reply to a review</h3>
    <form onSubmit={draft}>
      <textarea className="gin-area" rows={4} required maxLength={2000} value={review} onChange={(e) => setReview(e.target.value)} placeholder="Paste the customer’s review" aria-label="Customer review" />
      <div className="gin-filters"><label>Stars<select value={rating} onChange={(e) => setRating(Number(e.target.value))}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}</select></label><button type="submit" disabled={busy || review.trim().length < 3}>{busy ? "Writing…" : "Draft reply"}</button></div>
    </form>
    <Problem text={error} />
    {reply && <div role="status"><textarea className="gin-area" rows={4} value={reply} onChange={(e) => setReply(e.target.value)} aria-label="Reply draft" /><p className="gin-empty">An AI draft. Check it and remove private details before you post it. Nothing is posted for you.</p><CopyPrompt text={reply} /></div>}
  </section>;
}

export function LocalKeywords({ domain }: { domain: string }) {
  const { busy, error, send } = useTool(domain);
  const [services, setServices] = useState(""), [places, setPlaces] = useState("");
  const [groups, setGroups] = useState<Array<{ phrase: string; suggestions: string[] }> | null>(null);
  async function run(event: FormEvent) {
    event.preventDefault();
    const data = await send<{ groups: Array<{ phrase: string; suggestions: string[] }> }>({ action: "keywords", services, places });
    if (data) setGroups(data.groups);
  }
  return <section className="workspace-panel gin" aria-label="Local keyword ideas">
    <form className="gin-filters" onSubmit={run}>
      <label className="is-long">Services (up to 5, separated by commas)<input required maxLength={300} value={services} onChange={(e) => setServices(e.target.value)} placeholder="plumber, boiler repair" /></label>
      <label className="is-long">Cities or areas (up to 5)<input maxLength={300} value={places} onChange={(e) => setPlaces(e.target.value)} placeholder="Leeds, Bradford" /></label>
      <button type="submit" disabled={busy || !services.trim()}>{busy ? "Searching…" : "Find ideas"}</button>
    </form>
    <Problem text={error} />
    {groups && <div className="gin-grid is-wide" role="status">{groups.map((group) => <article key={group.phrase} className="gin-card"><h3>{group.phrase}</h3>{group.suggestions.length ? <ul>{group.suggestions.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="gin-empty">No suggestions returned.</p>}</article>)}</div>}
    <p className="gin-empty">Suggestions come from Google autocomplete for your website’s country. They show wording people use, not how often they search.</p>
  </section>;
}

export function LocalMarkup({ initial }: { initial: Pick<MarkupInput, "name" | "address" | "phone" | "url"> }) {
  const [data, setData] = useState<MarkupInput>({ type: "LocalBusiness", city: "", region: "", postalCode: "", country: "", latitude: "", longitude: "", opens: "09:00", closes: "18:00", days: [], ...initial });
  const field = (key: Exclude<keyof MarkupInput, "days" | "type">, label: string, long = false, type = "text") =>
    <label className={long ? "is-long" : undefined}>{label}<input type={type} maxLength={300} value={data[key]} onChange={(e) => setData({ ...data, [key]: e.target.value })} /></label>;
  return <section className="workspace-panel gin" aria-label="Local business markup">
    <div className="gin-filters">
      <label>Business type<select value={data.type} onChange={(e) => setData({ ...data, type: e.target.value })}>{BUSINESS_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
      {field("name", "Business name", true)}{field("address", "Street address", true)}{field("city", "City")}{field("region", "State or region")}{field("postalCode", "Postal code")}{field("country", "Country")}{field("phone", "Phone")}{field("url", "Website", true, "url")}{field("latitude", "Latitude")}{field("longitude", "Longitude")}{field("opens", "Opens", false, "time")}{field("closes", "Closes", false, "time")}
    </div>
    <fieldset className="local-days"><legend>Open on</legend>{WEEK.map((day) => <label key={day}><input type="checkbox" checked={data.days.includes(day)} onChange={(e) => setData({ ...data, days: e.target.checked ? [...data.days, day] : data.days.filter((item) => item !== day) })} /> {day.slice(0, 3)}</label>)}</fieldset>
    <pre className="gin-pre">{localBusinessMarkup(data)}</pre>
    <CopyPrompt text={localBusinessMarkup(data)} />
    <p className="gin-empty">Paste this into your home or contact page. Use only details that visitors can also see, then run the Business check again.</p>
  </section>;
}
