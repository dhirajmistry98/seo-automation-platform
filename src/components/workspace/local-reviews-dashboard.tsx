"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { readJson } from "@/lib/read-json";

type BusinessLocation = { name: string; label: string };
type Review = {
  name: string;
  reviewer?: { displayName?: string; isAnonymous?: boolean };
  starRating?: string;
  comment?: string;
  createTime?: string;
  updateTime?: string;
  reviewReply?: { comment?: string; updateTime?: string };
};
type Report = { locationName: string; averageRating: number | null; totalReviewCount: number; nextPageToken: string | null; generatedAt: string };
type PageData = Report & { reviews: Review[] };
const API = (domain: string) => `/api/sites/${encodeURIComponent(domain)}/business-profile`;
const ratingValue = (rating?: string) => ({ ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 } as Record<string, number>)[rating ?? ""] ?? 0;
const STAR_COLORS: Record<number, string> = { 5: "var(--lr-star-5)", 4: "var(--lr-star-4)", 3: "var(--lr-star-3)", 2: "var(--lr-star-2)", 1: "var(--lr-star-1)", 0: "var(--lr-star-0)" };
const mergeReviews = (current: Review[], incoming: Review[]) => [...new Map([...current, ...incoming].map((review) => [review.name, review])).values()].sort((a, b) => Date.parse(b.createTime || "") - Date.parse(a.createTime || ""));
const countLabel = (value: number) => new Intl.NumberFormat("en-IN").format(value);

function RatingGauge({ rating }: { rating: number | null }) {
  const radius = 65, circumference = Math.PI * radius, value = rating ?? 0;
  return <svg className="lr-gauge" viewBox="0 0 160 104" role="img" aria-label={rating === null ? "Average star rating unavailable" : `Average star rating ${rating.toFixed(1)} out of 5`}>
    <path className="lr-gauge-track" d="M 15 88 A 65 65 0 0 0 145 88" />
    <path className="lr-gauge-value" d="M 15 88 A 65 65 0 0 0 145 88" strokeDasharray={`${circumference * value / 5} ${circumference}`} />
    <text className="lr-gauge-number" x="80" y="70" textAnchor="middle">{rating === null ? "—" : rating.toFixed(1)}</text>
    <text className="lr-gauge-caption" x="80" y="90" textAnchor="middle">Avg. star rating</text>
  </svg>;
}

function ReviewProgressChart({ reviews }: { reviews: Review[] }) {
  const months = useMemo(() => {
    const now = new Date();
    const rows = Array.from({ length: 12 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
      return { key: `${date.getFullYear()}-${date.getMonth()}`, label: new Intl.DateTimeFormat("en", { month: "short" }).format(date), values: [0, 0, 0, 0, 0, 0] };
    });
    const byKey = new Map(rows.map((row, index) => [row.key, index]));
    for (const review of reviews) {
      if (!review.createTime) continue;
      const date = new Date(review.createTime), index = byKey.get(`${date.getFullYear()}-${date.getMonth()}`);
      if (index === undefined) continue;
      const star = ratingValue(review.starRating);
      rows[index].values[star] += 1;
    }
    return rows;
  }, [reviews]);
  const max = Math.max(1, ...months.map((month) => month.values.reduce((sum, count) => sum + count, 0)));
  const chartHeight = 150, baseY = 176, barWidth = 28, gap = 24;
  return <div className="lr-chart-scroll"><svg className="lr-chart" viewBox="0 0 680 205" role="img" aria-label={`Review progress over the last 12 months, ${reviews.length} reviews loaded`}>
    {[0, 1, 2, 3].map((step) => { const y = baseY - chartHeight * step / 3; return <g key={step}><line className="lr-gridline" x1="40" x2="650" y1={y} y2={y} /><text className="lr-axis-label" x="30" y={y + 4} textAnchor="end">{Math.round(max * step / 3)}</text></g>; })}
    {months.map((month, index) => {
      const total = month.values.reduce((sum, count) => sum + count, 0), x = 54 + index * (barWidth + gap);
      let y = baseY;
      const bars = [5, 4, 3, 2, 1, 0].map((stars) => {
        const count = month.values[stars], height = total ? (count / max) * chartHeight : 0;
        y -= height;
        return count ? <rect key={stars} x={x} y={y} width={barWidth} height={height} rx="2" fill={STAR_COLORS[stars]}><title>{`${month.label}: ${count} ${stars ? `${stars}-star` : "unrated"} review${count === 1 ? "" : "s"}`}</title></rect> : null;
      });
      return <g key={month.key}>{bars}<text className="lr-axis-label" x={x + barWidth / 2} y="198" textAnchor="middle">{month.label}</text></g>;
    })}
  </svg></div>;
}

export function LocalReviewsDashboard({ domain, canConnect }: { domain: string; canConnect: boolean }) {
  const [locations, setLocations] = useState<BusinessLocation[]>([]);
  const [locationName, setLocationName] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [directoryNotice, setDirectoryNotice] = useState("");
  const [onlyUnreplied, setOnlyUnreplied] = useState(false);
  const [ratingFilter, setRatingFilter] = useState("all");
  const [visibleReviewCount, setVisibleReviewCount] = useState(50);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [draftBusy, setDraftBusy] = useState("");
  const [draftError, setDraftError] = useState("");
  const quotaExceeded = /quota exceeded|resource_exhausted|requests per minute|429 too many requests|temporarily rate limited/i.test(error);
  const connectionNeeded = /not connected|sign-in has expired|reconnect Business Profile to continue|Connect Google Business Profile/i.test(error);
  const connectionExpired = /sign-in has expired|reconnect Business Profile to continue/i.test(error);
  const connectHref = `/api/integrations/google/business_profile/authorize?domain=${encodeURIComponent(domain)}`;

  const fetchReviewPage = useCallback(async (location: string, pageToken?: string) => {
    const response = await fetch(API(domain), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reviewLocation: location, pageToken }) });
    const data = await readJson(response) as unknown as PageData;
    if (!response.ok) throw new Error((data as unknown as { error?: string }).error || "Could not load Google reviews.");
    return data;
  }, [domain]);

  const syncReviews = useCallback(async (location: string, loadOlder: boolean, startToken?: string) => {
    if (!location) return;
    setBusy(true); setError("");
    try {
      let pageToken: string | undefined = startToken;
      let pageNumber = 0;
      do {
        const data = await fetchReviewPage(location, pageToken);
        setReport({ locationName: data.locationName, averageRating: data.averageRating, totalReviewCount: data.totalReviewCount, nextPageToken: data.nextPageToken, generatedAt: data.generatedAt });
        setReviews((current) => mergeReviews(current, data.reviews || []));
        pageToken = data.nextPageToken || undefined;
        pageNumber += 1;
      } while (loadOlder && pageToken && pageNumber < 100);
      if (pageToken && pageNumber >= 100) setError("Loaded the first 5,000 reviews. Use Refresh reviews again to continue if this location has more.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not load Google reviews."); }
    finally { setBusy(false); }
  }, [fetchReviewPage]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      setLoading(true); setError("");
      try {
        const savedResponse = await fetch(`${API(domain)}?savedReviews=1`, { cache: "no-store" });
        const saved = await readJson(savedResponse);
        if (!savedResponse.ok) throw new Error(saved.error || "Could not load the saved review report.");
        const rawSavedReport = saved.latestReport as Report | null;
        const savedReviews = Array.isArray(saved.reviews) ? saved.reviews as Review[] : [];
        if (!active) return;
        if (rawSavedReport) { setReport(rawSavedReport); setReviews(savedReviews); setLocationName(rawSavedReport.locationName); }

        const accountResponse = await fetch(API(domain), { cache: "no-store" });
        const accountData = await readJson(accountResponse);
        if (!accountResponse.ok) throw new Error(accountData.error || "Connect Google Business Profile to load your reviews.");
        const accounts = Array.isArray(accountData.accounts) ? accountData.accounts as Array<{ name?: string; accountName?: string }> : [];
        let usedCachedDirectory = accountData.stale === true;
        const accountLocations: BusinessLocation[][] = [];
        for (const account of accounts.filter((item) => item.name)) {
          const response = await fetch(`${API(domain)}?account=${encodeURIComponent(account.name!)}`, { cache: "no-store" });
          const data = await readJson(response);
          if (!response.ok) throw new Error(data.error || "Could not list your Business Profile locations.");
          usedCachedDirectory ||= data.stale === true;
          const mapped = (Array.isArray(data.locations) ? data.locations : []).flatMap((location: { name?: string; title?: string; storefrontAddress?: { locality?: string; administrativeArea?: string } }) => {
            const id = location.name?.match(/^locations\/(\d{1,30})$/)?.[1];
            const accountId = account.name?.match(/^accounts\/(\d{1,30})$/)?.[1];
            if (!id || !accountId) return [];
            const address = [location.storefrontAddress?.locality, location.storefrontAddress?.administrativeArea].filter(Boolean).join(", ");
            return [{ name: `accounts/${accountId}/locations/${id}`, label: `${location.title || location.name}${address ? ` · ${address}` : ""}` }];
          });
          accountLocations.push(mapped);
        }
        const allLocations = accountLocations.flat();
        const savedReport = rawSavedReport && allLocations.some((item) => item.name === rawSavedReport.locationName) ? rawSavedReport : null;
        const chosen = savedReport?.locationName || allLocations[0]?.name || "";
        if (!active) return;
        setLocations(allLocations); setLocationName(chosen);
        setDirectoryNotice(usedCachedDirectory ? "Google could not refresh the Business Profile directory. Showing the last saved account and location list." : "");
        if (savedReport) {
          setReport(savedReport); setReviews(savedReviews);
          setLoading(false);
          // Refresh stale saved data on return, at most once per day in this tab, like Search Console.
          const stale = !savedReport.generatedAt || Date.now() - new Date(savedReport.generatedAt).getTime() > 24 * 3_600_000;
          const key = `gbp-review-sync:${domain}:${savedReport.locationName}:${new Date().toISOString().slice(0, 10)}`;
          let alreadyTried = false;
          if (stale) {
            try { alreadyTried = sessionStorage.getItem(key) === "1"; if (!alreadyTried) sessionStorage.setItem(key, "1"); } catch {}
          }
          if (stale && !alreadyTried) void syncReviews(savedReport.locationName, savedReviews.length < savedReport.totalReviewCount);
        } else {
          if (rawSavedReport) { setReport(null); setReviews([]); }
          setLoading(false);
        }
      } catch (caught) {
        if (active) { setError(caught instanceof Error ? caught.message : "Could not load Business Profile locations."); setLoading(false); }
      }
    }
    void initialize();
    return () => { active = false; };
  }, [domain, syncReviews]);

  const filteredReviews = useMemo(() => reviews.filter((review) => {
    if (onlyUnreplied && review.reviewReply?.comment) return false;
    return ratingFilter === "all" || String(ratingValue(review.starRating)) === ratingFilter;
  }), [onlyUnreplied, ratingFilter, reviews]);
  const visibleReviews = filteredReviews.slice(0, visibleReviewCount);
  const ratings = useMemo(() => reviews.reduce((counts, review) => { counts[ratingValue(review.starRating)] += 1; return counts; }, [0, 0, 0, 0, 0, 0]), [reviews]);
  const repliedCount = reviews.filter((review) => review.reviewReply?.comment).length;
  const ratingLegend = [5, 4, 3, 2, 1, 0];

  async function draftReply(review: Review) {
    const reviewText = review.comment?.trim();
    if (!reviewText) { setDraftError("This review has no written text to use for a reply."); return; }
    setDraftBusy(review.name); setDraftError("");
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/local-seo/tools`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reply", review: reviewText, rating: ratingValue(review.starRating) || 5 }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Could not draft a reply.");
      setDrafts((current) => ({ ...current, [review.name]: data.reply }));
    } catch (caught) { setDraftError(caught instanceof Error ? caught.message : "Could not draft a reply."); }
    finally { setDraftBusy(""); }
  }

  return <section className="local-review-dashboard" aria-label="Google Business Profile reviews">
    <div className="lr-controls">
      <label>Business Profile location<select value={locationName} onChange={(event) => { setLocationName(event.target.value); setReport(null); setReviews([]); }} disabled={loading || locations.length === 0}>
        {locations.length ? locations.map((location) => <option key={location.name} value={location.name}>{location.label}</option>) : <option value="">No locations available</option>}
      </select></label>
      <button type="button" className="lr-primary" disabled={loading || busy || !locationName} onClick={() => void syncReviews(locationName, true)}>{busy ? "Syncing reviews…" : report ? "Refresh reviews" : "Run review report"}</button>
      {report && <p className="lr-sync-time">Last synced {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(report.generatedAt))}</p>}
    </div>
    {error && <p className="lr-error" role="alert">{quotaExceeded ? "Google temporarily rate limited Business Profile account lookups for this app’s Cloud project. Switching to another Business Profile account will not change this project quota. Try again after the short cooldown or ask your Cloud project admin to check the quota." : error}{!quotaExceeded && connectionNeeded && <> {canConnect ? <a href={connectHref}>{connectionExpired ? "Reconnect" : "Connect"} Google Business Profile</a> : <Link href={`/dashboard/integrations?site=${encodeURIComponent(domain)}`}>Ask an integration manager to connect</Link>}</>}</p>}
    {directoryNotice && <p className="lr-directory-note" role="status">{directoryNotice}</p>}
    {loading && <div className="lr-empty" role="status">Loading your Business Profile and saved reviews…</div>}
    {!loading && !report && <div className="lr-empty"><strong>{locations.length ? "Run your first review report" : error ? "Business Profile locations could not be checked" : "No Business Profile locations found"}</strong><p>{locations.length ? "Choose a location and run the report to save your real review count, rating, progress and review list." : error ? quotaExceeded ? "Google did not return the location list, so this does not mean your profile has no locations. Wait for the project quota cooldown, then reload this page." : "We could not confirm whether this account has accessible locations. Check the error above and try again." : "Connect an eligible Google Business Profile with at least one accessible location to view reviews."}</p></div>}
    {report && <>
      <div className="lr-overview">
        <article className="lr-card lr-progress"><header><h2>Review Progress</h2><span>{reviews.length} loaded · last 12 months</span></header>
          <div className="lr-legend">{ratingLegend.map((stars) => <span key={stars}><i style={{ background: STAR_COLORS[stars] }} />{stars ? `${stars} Star` : "No rating"}</span>)}</div>
          <ReviewProgressChart reviews={reviews} />
        </article>
        <div className="lr-side-cards">
          <article className="lr-card lr-total"><h2>Total Reviews</h2><strong>{countLabel(report.totalReviewCount)}</strong><small>on Google</small></article>
          <article className="lr-card lr-average"><h2>Average Star Rating</h2><RatingGauge rating={report.averageRating} /></article>
        </div>
      </div>
      <article className="lr-card lr-distribution"><h2>Rating breakdown</h2><div>{ratingLegend.map((stars) => <span key={stars}><i style={{ background: STAR_COLORS[stars] }} />{stars ? `${stars} star` : "No rating"}<strong>{countLabel(ratings[stars])}</strong></span>)}</div></article>
      <article className="lr-card lr-review-list">
        <header className="lr-review-head"><div><h2>Reviews ({countLabel(report.totalReviewCount)})</h2><span className="lr-average-inline">★ {report.averageRating === null ? "—" : report.averageRating.toFixed(1)}</span></div>
          <div className="lr-filters"><label className="lr-segment"><button type="button" className={!onlyUnreplied ? "is-selected" : ""} onClick={() => { setOnlyUnreplied(false); setVisibleReviewCount(50); }}>All</button><button type="button" className={onlyUnreplied ? "is-selected" : ""} onClick={() => { setOnlyUnreplied(true); setVisibleReviewCount(50); }}>Not Replied</button></label>
            <label className="lr-rating-filter">Rating<select value={ratingFilter} onChange={(event) => { setRatingFilter(event.target.value); setVisibleReviewCount(50); }}><option value="all">Any rating</option>{[5, 4, 3, 2, 1].map((value) => <option key={value} value={String(value)}>{value} stars</option>)}</select></label>
          </div>
        </header>
        {filteredReviews.length ? <div className="lr-review-items">{visibleReviews.map((review) => {
          const stars = ratingValue(review.starRating), replied = Boolean(review.reviewReply?.comment);
          return <article className="lr-review" key={review.name}>
            <div className="lr-review-top"><span className="lr-google-mark" aria-label="Google review">G</span><strong>{review.reviewer?.isAnonymous ? "Anonymous reviewer" : review.reviewer?.displayName || "Google reviewer"}</strong><span className="lr-stars" aria-label={stars ? `${stars} out of 5 stars` : "No rating"}>{stars ? "★".repeat(stars) : "No rating"}</span><time>{review.createTime ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(new Date(review.createTime)) : "Date unavailable"}</time></div>
            {review.comment && <p className="lr-review-comment">{review.comment}</p>}
            {replied && <div className="lr-existing-reply"><strong>Business reply</strong><p>{review.reviewReply?.comment}</p></div>}
            {!replied && review.comment && stars > 0 && <button className="lr-draft-button" type="button" onClick={() => void draftReply(review)} disabled={draftBusy === review.name}>{draftBusy === review.name ? "Drafting…" : "Draft AI reply"}</button>}
            {drafts[review.name] && <div className="lr-draft"><label>AI reply draft<textarea rows={3} value={drafts[review.name]} onChange={(event) => setDrafts((current) => ({ ...current, [review.name]: event.target.value }))} /></label><small>Review and edit this draft, then post it in Google. It has not been posted.</small></div>}
          </article>;
        })}</div> : <p className="lr-empty-small">No reviews match these filters.</p>}
        {filteredReviews.length > visibleReviews.length && <button type="button" className="lr-more" onClick={() => setVisibleReviewCount((count) => count + 50)}>Show 50 more loaded reviews · {countLabel(filteredReviews.length - visibleReviews.length)} remaining</button>}
        {report.nextPageToken && report.totalReviewCount > reviews.length && <button type="button" className="lr-more" onClick={() => void syncReviews(locationName, true, report.nextPageToken || undefined)} disabled={busy}>{busy ? "Loading reviews…" : `Load older reviews · ${countLabel(Math.max(0, report.totalReviewCount - reviews.length))} remaining`}</button>}
        {draftError && <p className="lr-error" role="alert">{draftError}</p>}
      </article>
      <article className="lr-card lr-ai-replies"><div><p className="workspace-eyebrow"><span /> AI REPLIES</p><h2>Reply to reviews with care</h2><p>Draft an AI-assisted response from a review above. You decide what to post; nothing is sent automatically.</p></div><dl><div><dt>Business replies</dt><dd>{countLabel(repliedCount)} of {countLabel(reviews.length)} loaded</dd></div><div><dt>Waiting for a reply</dt><dd>{countLabel(Math.max(0, reviews.length - repliedCount))}</dd></div></dl></article>
    </>}
  </section>;
}
