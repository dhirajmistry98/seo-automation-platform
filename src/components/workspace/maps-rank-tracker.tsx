"use client";

import { useEffect, useState, type FormEvent } from "react";

type Place = { id: string; name: string; address: string; website: string; lat: number; lng: number };
type Cell = { row: number; col: number; lat: number; lng: number; rank: number | null };
type Summary = { total: number; found: number; top3: number; averageRank: number | null; visibility: number };
type Check = { id: string; keyword: string; business: { name: string; placeId: string }; size: number; spacingKm: number; cells: Cell[]; summary: Summary; createdAt: string };

const tone = (rank: number | null) => (rank === null ? "none" : rank <= 3 ? "top" : rank <= 10 ? "mid" : "low");

function Grid({ check }: { check: Check }) {
  const { summary } = check;
  return <div className="mrg-result" role="status">
    <div className="mrg-stats">
      <div><b>{summary.averageRank ?? "n/a"}</b><span>Average rank where found</span></div>
      <div><b>{summary.top3}/{summary.total}</b><span>Spots in the top 3</span></div>
      <div><b>{summary.found}/{summary.total}</b><span>Spots where you appear</span></div>
      <div><b>{summary.visibility}%</b><span>Top-3 coverage</span></div>
    </div>
    <div className="mrg-grid" style={{ gridTemplateColumns: `repeat(${check.size}, minmax(0, 1fr))` }} aria-label={`Rank at each of ${check.cells.length} spots around the business`}>
      {check.cells.map((cell) => <div key={`${cell.row}-${cell.col}`} className={`mrg-cell is-${tone(cell.rank)}`} title={`${cell.lat}, ${cell.lng}`}>{cell.rank ?? "20+"}</div>)}
    </div>
    <p className="mrg-note">Each square is one Google Maps search from that spot, {check.spacingKm} km apart. Green is rank 1 to 3, amber 4 to 10, red 11 to 20, grey is not in the first 20. Checked {new Date(check.createdAt).toLocaleString()}.</p>
  </div>;
}

export function MapsRankTracker({ domain, suggested }: { domain: string; suggested: string }) {
  const api = `/api/sites/${encodeURIComponent(domain)}/maps-rank`;
  const [configured, setConfigured] = useState(true);
  const [history, setHistory] = useState<Check[]>([]);
  const [query, setQuery] = useState(suggested);
  const [places, setPlaces] = useState<Place[]>([]);
  const [chosen, setChosen] = useState<Place | null>(null);
  const [keyword, setKeyword] = useState("");
  const [size, setSize] = useState(3);
  const [spacing, setSpacing] = useState(2);
  const [busy, setBusy] = useState<"" | "find" | "check">("");
  const [error, setError] = useState("");
  const [shown, setShown] = useState<Check | null>(null);

  useEffect(() => {
    let live = true;
    fetch(api).then((response) => response.json()).then((data) => { if (live && data.checks) { setConfigured(Boolean(data.configured)); setHistory(data.checks); setShown(data.checks[0] ?? null); } }).catch(() => undefined);
    return () => { live = false; };
  }, [api]);

  async function call(body: object) {
    const response = await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The request failed. Please try again.");
    return data;
  }
  async function find(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy("find"); setError(""); setChosen(null);
    try { const data = await call({ action: "find", query }); setPlaces(data.places); if (!data.places.length) setError("No business found. Add the city to the name."); else setChosen(data.places[0]); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The request failed."); }
    finally { setBusy(""); }
  }
  async function run(event: FormEvent) {
    event.preventDefault();
    if (busy || !chosen) return;
    setBusy("check"); setError("");
    try {
      const data = await call({ action: "check", keyword, placeId: chosen.id, name: chosen.name, website: chosen.website, lat: chosen.lat, lng: chosen.lng, size, spacingKm: spacing });
      setShown(data); setHistory((rows) => [data, ...rows].slice(0, 20));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The request failed."); }
    finally { setBusy(""); }
  }
  const calls = size * size;
  return <section className="workspace-panel gin mrg" aria-label="Google Maps rank grid">
    {!configured && <p role="alert" className="gin-error">Google Maps is not set up on this server. Add GOOGLE_MAPS_API_KEY with Places API (New) enabled.</p>}
    <form className="gin-filters" onSubmit={find}>
      <label className="is-long">1. Find your business on Google Maps<input value={query} onChange={(event) => setQuery(event.target.value)} required minLength={3} maxLength={160} placeholder="Business name and city" /></label>
      <button type="submit" disabled={busy !== "" || !configured}>{busy === "find" ? "Searching…" : "Find business"}</button>
    </form>
    {places.length > 0 && <div className="mrg-places" role="radiogroup" aria-label="Matching businesses">{places.map((place) => <label key={place.id} className={chosen?.id === place.id ? "is-on" : ""}><input type="radio" name="place" checked={chosen?.id === place.id} onChange={() => setChosen(place)} /><span><strong>{place.name}</strong><small>{place.address}</small></span></label>)}</div>}
    {chosen && <form className="gin-filters" onSubmit={run}>
      <label className="is-long">2. What would a customer search?<input value={keyword} onChange={(event) => setKeyword(event.target.value)} required minLength={2} maxLength={120} placeholder="e.g. wooden furniture store" /></label>
      <label>Grid<select value={size} onChange={(event) => setSize(Number(event.target.value))}><option value={3}>3 x 3 (9 searches)</option><option value={5}>5 x 5 (25 searches)</option></select></label>
      <label>Spacing<select value={spacing} onChange={(event) => setSpacing(Number(event.target.value))}><option value={1}>1 km</option><option value={2}>2 km</option><option value={5}>5 km</option></select></label>
      <button type="submit" disabled={busy !== ""}>{busy === "check" ? "Checking…" : "Check rankings"}</button>
      <p className="mrg-note">This makes {calls} Google Maps searches on your Google Maps key. Up to 10 checks a day per website.</p>
    </form>}
    {error && <p role="alert" className="gin-error">{error}</p>}
    {shown && <><h3 className="mrg-title">{shown.business.name} · “{shown.keyword}”</h3><Grid check={shown} /></>}
    {history.length > 1 && <div className="mrg-history"><h3>Earlier checks</h3><ul>{history.map((row) => <li key={row.id}><button type="button" onClick={() => setShown(row)} aria-pressed={shown?.id === row.id}>{new Date(row.createdAt).toLocaleDateString()} · “{row.keyword}” · avg {row.summary.averageRank ?? "n/a"} · top 3 in {row.summary.top3}/{row.summary.total}</button></li>)}</ul></div>}
    <p className="mrg-note">Ranks come from Google Maps results near each spot, so they can differ a little from what a real person sees, and they change through the day. Rank 20+ means not in the first 20 results.</p>
  </section>;
}
