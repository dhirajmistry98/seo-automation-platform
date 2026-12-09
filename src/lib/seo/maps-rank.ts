/** Google Maps ranking grid: where a business appears in Google Maps results when searched from points around it. Uses Places API (New) Text Search. */

export type Place = { id: string; name: string; address: string; website: string; lat: number; lng: number };
export type GridPoint = { row: number; col: number; lat: number; lng: number };
export type Target = { placeId?: string; website?: string; name?: string };
export type Cell = GridPoint & { rank: number | null };

export const GRID_SIZES = [3, 5] as const;
export const SPACINGS_KM = [1, 2, 5] as const;
export const RESULTS_PER_POINT = 20;
const PLACES_URL = "https://places.googleapis.com/v1/places:searchText";
const FIELDS = "places.id,places.displayName,places.formattedAddress,places.websiteUri,places.location";

/** A size x size grid centred on the business. Latitude and longitude steps are corrected so spacing is in real kilometres. */
export function gridPoints(lat: number, lng: number, size: number, spacingKm: number): GridPoint[] {
  const latStep = spacingKm / 110.574;
  const lngStep = spacingKm / (111.32 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  const mid = (size - 1) / 2;
  const points: GridPoint[] = [];
  for (let row = 0; row < size; row += 1) for (let col = 0; col < size; col += 1) {
    points.push({ row, col, lat: round(lat + (mid - row) * latStep), lng: round(lng + (col - mid) * lngStep) });
  }
  return points;
}
const round = (value: number) => Math.round(value * 1e6) / 1e6;

const host = (value?: string) => { if (!value) return ""; try { return new URL(/^https?:/i.test(value ?? "") ? value! : `https://${value}`).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const plain = (value?: string) => (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** 1-based position of the target in one result list, or null when it is not in the list. Matches by place id first, then website host, then exact name. */
export function rankOf(places: Array<Pick<Place, "id" | "name" | "website">>, target: Target): number | null {
  const wanted = host(target.website);
  const name = plain(target.name);
  const index = places.findIndex((place) =>
    (target.placeId && place.id === target.placeId)
    || (wanted && host(place.website) === wanted)
    || (!target.placeId && !wanted && name && plain(place.name) === name));
  return index < 0 ? null : index + 1;
}

export function summarize(cells: Array<Pick<Cell, "rank">>) {
  const found = cells.filter((cell): cell is { rank: number } => typeof cell.rank === "number");
  const total = cells.length;
  return {
    total,
    found: found.length,
    top3: found.filter((cell) => cell.rank <= 3).length,
    averageRank: found.length ? Math.round((found.reduce((sum, cell) => sum + cell.rank, 0) / found.length) * 10) / 10 : null,
    visibility: total ? Math.round((found.filter((cell) => cell.rank <= 3).length / total) * 100) : 0,
  };
}

type Fetcher = typeof fetch;
type Raw = { id?: string; displayName?: { text?: string }; formattedAddress?: string; websiteUri?: string; location?: { latitude?: number; longitude?: number } };

/** One Text Search call. Google's response and errors are never passed on to the browser. */
export async function searchPlaces(apiKey: string, query: string, bias?: { lat: number; lng: number; radiusMeters: number }, fetcher: Fetcher = fetch): Promise<Place[]> {
  const body: Record<string, unknown> = { textQuery: query, pageSize: RESULTS_PER_POINT, languageCode: "en" };
  if (bias) body.locationBias = { circle: { center: { latitude: bias.lat, longitude: bias.lng }, radius: Math.min(50_000, Math.max(100, bias.radiusMeters)) } };
  const response = await fetcher(PLACES_URL, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": apiKey, "x-goog-fieldmask": FIELDS }, body: JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(10_000) });
  if (!response.ok) { await response.body?.cancel(); throw new MapsError(response.status === 403 || response.status === 400 ? "Google Maps rejected the request. Check that Places API (New) is enabled for the key." : "Google Maps is unavailable. Try again later."); }
  const data = (await response.json().catch(() => ({}))) as { places?: Raw[] };
  return (data.places ?? []).flatMap((place) => place.id && typeof place.location?.latitude === "number" && typeof place.location.longitude === "number"
    ? [{ id: place.id, name: place.displayName?.text ?? "", address: place.formattedAddress ?? "", website: place.websiteUri ?? "", lat: place.location.latitude, lng: place.location.longitude }] : []);
}

export class MapsError extends Error {}

/** Runs the whole grid, a few points at a time. */
export async function checkGrid(apiKey: string, keyword: string, target: Target, center: { lat: number; lng: number }, size: number, spacingKm: number, fetcher: Fetcher = fetch): Promise<Cell[]> {
  const points = gridPoints(center.lat, center.lng, size, spacingKm);
  const cells: Cell[] = new Array(points.length);
  let next = 0;
  async function worker() {
    while (next < points.length) {
      const index = next++;
      const point = points[index];
      const places = await searchPlaces(apiKey, keyword, { lat: point.lat, lng: point.lng, radiusMeters: spacingKm * 750 }, fetcher);
      cells[index] = { ...point, rank: rankOf(places, target) };
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, points.length) }, worker));
  return cells;
}
