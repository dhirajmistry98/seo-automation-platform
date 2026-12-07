"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, ChevronDown, ExternalLink, LoaderCircle, RefreshCw } from "lucide-react";
import { readJson } from "@/lib/read-json";
import { GoogleIndexingPanel } from "@/components/workspace/google-indexing-panel";
import { useSavedReportAutoRefresh } from "@/lib/use-saved-report-auto-refresh";

type Service = { service: string; label: string; status: string; checkFailed?: boolean; providerEmail?: string | null };
type Property = { siteUrl: string; permissionLevel?: string };
type SearchRow = { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number };
type SearchComparison = { keys: string[]; clicks: { current: number; previous: number; changePercent: number | null } };
type GoogleAccount = { name: string; accountName?: string; title?: string };
type AnalyticsProperty = { property: string; displayName: string };
type MerchantResult = { productPerformanceView?: { date?: { year?: number; month?: number; day?: number }; clicks?: string; impressions?: string; clickThroughRate?: number; conversions?: number } };
type BusinessLocation = { name: string; title?: string; storefrontAddress?: { locality?: string; regionCode?: string } };
type SearchReportOptions = { property: string; dimension: string; startDate?: string; endDate?: string; country?: string; compare?: boolean };
type AnalyticsReportOptions = { propertyId: string; startDate?: string; endDate?: string };
function latestDateRange(startDate?: string, endDate?: string, lagDays = 1) {
  if (!startDate || !endDate) return {};
  const from = Date.parse(`${startDate}T00:00:00Z`);
  const to = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return {};
  const day = 86_400_000;
  const span = Math.round((to - from) / day) + 1;
  const latestEnd = new Date(Date.now() - lagDays * day).toISOString().slice(0, 10);
  const latestStart = new Date(Date.parse(`${latestEnd}T00:00:00Z`) - (span - 1) * day).toISOString().slice(0, 10);
  return { startDate: latestStart, endDate: latestEnd };
}
export function GoogleDataCard({ domain, canConnect }: { domain: string; canConnect: boolean }) {
  const [services, setServices] = useState<Service[]>([]);
  const [servicesLoaded, setServicesLoaded] = useState(false);
  const [servicesFailed, setServicesFailed] = useState(false);
  const [properties, setProperties] = useState<Property[]>([]);
  const [otherProperties, setOtherProperties] = useState<string[]>([]);
  const [propertiesLoaded, setPropertiesLoaded] = useState(false);
  const [property, setProperty] = useState("");
  const [dimension, setDimension] = useState("query");
  const [rows, setRows] = useState<SearchRow[]>([]);
  const [searchReportLoaded, setSearchReportLoaded] = useState(false);
  const [searchGeneratedAt, setSearchGeneratedAt] = useState<string | null>(null);
  const [searchRefreshOptions, setSearchRefreshOptions] = useState<SearchReportOptions | null>(null);
  const [analyticsPropertyId, setAnalyticsPropertyId] = useState("");
  const [analyticsProperties, setAnalyticsProperties] = useState<AnalyticsProperty[]>([]);
  const [searchComparison, setSearchComparison] = useState<SearchComparison[]>([]);
  const [searchOpportunityCount, setSearchOpportunityCount] = useState(0);
  const [analyticsReport, setAnalyticsReport] = useState<{ rows?: Array<{ dimensionValues?: Array<{ value?: string }>; metricValues?: Array<{ value?: string }> }>; comparison?: Record<string, { current: number; previous: number; changePercent: number | null }>; landingPages?: Array<{ dimensionValues?: Array<{ value?: string }>; metricValues?: Array<{ value?: string }> }>; dateRange?: { startDate: string; endDate: string }; previousDateRange?: { startDate: string; endDate: string } } | null>(null);
  const [analyticsReportLoaded, setAnalyticsReportLoaded] = useState(false);
  const [analyticsGeneratedAt, setAnalyticsGeneratedAt] = useState<string | null>(null);
  const [analyticsRefreshOptions, setAnalyticsRefreshOptions] = useState<AnalyticsReportOptions | null>(null);
  const [merchantAccounts, setMerchantAccounts] = useState<GoogleAccount[]>([]);
  const [merchantAccountId, setMerchantAccountId] = useState("");
  const [merchantRows, setMerchantRows] = useState<MerchantResult[]>([]);
  const [merchantReportLoaded, setMerchantReportLoaded] = useState(false);
  const [merchantGeneratedAt, setMerchantGeneratedAt] = useState<string | null>(null);
  const [businessAccounts, setBusinessAccounts] = useState<GoogleAccount[]>([]);
  const [businessAccountsLoading, setBusinessAccountsLoading] = useState(false);
  const businessAccountsRequest = useRef(false);
  const [businessAccount, setBusinessAccount] = useState("");
  const [businessLocations, setBusinessLocations] = useState<BusinessLocation[]>([]);
  const [businessLocation, setBusinessLocation] = useState("");
  const [businessSeries, setBusinessSeries] = useState<Record<string, unknown> | null>(null);
  const [businessGeneratedAt, setBusinessGeneratedAt] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  // Each report section keeps its own message so one service's error never hides another's.
  const [analyticsMessage, setAnalyticsMessage] = useState("");
  const [merchantMessage, setMerchantMessage] = useState("");
  const [merchantNeedsRegistration, setMerchantNeedsRegistration] = useState(false);
  const [merchantRegisterId, setMerchantRegisterId] = useState("");
  const [busy, setBusy] = useState(false);
  // null until the check finishes, so a connected site never flashes "Not connected".
  const [bing, setBing] = useState<{ connected: boolean; siteUrl: string | null; needsReconnect?: boolean; checkFailed?: boolean; failed?: boolean } | null>(null);
  useEffect(() => {
    let active = true;
    fetch(`/api/sites/${encodeURIComponent(domain)}/bing${canConnect ? "?verify=1" : ""}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await readJson(response);
        if (!response.ok) throw new Error(data.error || "Could not check the Bing connection.");
        if (active) setBing({ connected: Boolean(data.connected), siteUrl: data.siteUrl || null, needsReconnect: Boolean(data.needsReconnect), checkFailed: Boolean(data.checkFailed) });
      })
      .catch(() => { if (active) setBing({ connected: false, siteUrl: null, failed: true }); });
    return () => { active = false; };
  }, [domain, canConnect]);
  useEffect(() => {
    let active = true;
    fetch(`/api/integrations/google/status?domain=${encodeURIComponent(domain)}${canConnect ? "&verify=1" : ""}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await readJson(response);
        if (!response.ok) throw new Error(data.error || "Could not read Google connections.");
        if (active) { setServices(data.services || []); setServicesLoaded(true); setServicesFailed(false); }
      })
      .catch((error) => { if (active) { setServicesLoaded(true); setServicesFailed(true); setMessage(error instanceof Error ? error.message : "Could not read Google connections."); } });
    return () => { active = false; };
  }, [domain, canConnect]);
  useEffect(() => {
    if (!services.some((item) => item.service === "search_console" && item.status === "connected")) return;
    let active = true;
    fetch(`/api/sites/${encodeURIComponent(domain)}/search-console`, { cache: "no-store" })
      .then(async (response) => {
        const data = await readJson(response);
        if (!response.ok) throw new Error(data.error || "Could not list Search Console properties.");
        const next = data.properties as Property[];
        if (active) {
          setProperties(next);
          setOtherProperties((data.otherProperties || []) as string[]);
          setPropertiesLoaded(true);
          const saved = data.latestReport;
          const selected = next.some((item) => item.siteUrl === saved?.property) ? saved.property : next[0]?.siteUrl || "";
          setProperty((current) => current && next.some((item) => item.siteUrl === current) ? current : selected);
          if (saved && saved.property === selected) {
            setDimension(saved.dimension || "query");
            setRows(saved.rows || []);
            setSearchComparison(saved.comparisonRows || []);
            setSearchOpportunityCount((saved.queryOpportunities || []).length);
            setSearchReportLoaded(true);
            setSearchGeneratedAt(saved.generatedAt || null);
            setSearchRefreshOptions({ property: saved.property, dimension: saved.dimension || "query", startDate: saved.startDate, endDate: saved.endDate, country: saved.country, compare: saved.previousDateRange !== null });
            setMessage(`Saved Search Console report restored${saved.generatedAt ? ` · last loaded ${new Date(saved.generatedAt).toLocaleString("en-IN")}` : ""}.`);
          }
        }
      })
      .catch((error) => { if (active) { setPropertiesLoaded(true); setMessage(error instanceof Error ? error.message : "Could not list Search Console properties."); } });
    return () => { active = false; };
  }, [services, domain]);
  useEffect(() => {
    if (!services.some((item) => item.service === "analytics" && item.status === "connected")) return;
    let active = true;
    fetch(`/api/sites/${encodeURIComponent(domain)}/analytics`, { cache: "no-store" })
      .then(async (response) => {
        const data = await readJson(response);
        if (!response.ok) throw new Error(data.error || "Could not list GA4 properties.");
        const next = (data.properties || []) as AnalyticsProperty[];
        if (active) {
          setAnalyticsProperties(next);
          const email = services.find((item) => item.service === "analytics")?.providerEmail;
          setAnalyticsMessage(next.length ? "" : `No GA4 properties were found for ${email || "the connected Google account"}. Create a GA4 property for this website in Google Analytics (or ask its owner to add this account), then reload. You can also type a property ID below.`);
          const saved = data.latestReport;
          const savedId = String(saved?.propertyId || "").replace(/^properties\//, "");
          const selectedId = next.some((item) => item.property === `properties/${savedId}`) ? savedId : next[0]?.property.split("/").at(-1) || "";
          setAnalyticsPropertyId((current) => current && next.some((item) => item.property === `properties/${current}`) ? current : selectedId || current);
          if (saved?.report && savedId === selectedId) {
            setAnalyticsReport(saved.report);
            setAnalyticsReportLoaded(true);
            setAnalyticsGeneratedAt(saved.generatedAt || null);
            setAnalyticsRefreshOptions({ propertyId: savedId, startDate: saved.startDate, endDate: saved.endDate });
            setAnalyticsMessage(`Saved GA4 report restored${saved.generatedAt ? ` · last loaded ${new Date(saved.generatedAt).toLocaleString("en-IN")}` : ""}.`);
          }
        }
      })
      .catch((error) => { if (active) setAnalyticsMessage(error instanceof Error ? error.message : "Could not list GA4 properties."); });
    return () => { active = false; };
  }, [services, domain]);
  async function runReport() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/search-console`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ property, dimension }) });
      const data = await readJson(response); if (!response.ok) throw new Error(data.error || "Could not load the Search Console report. Check that your property is connected.");
      setRows(data.report.rows || []); setSearchComparison(data.report.comparisonRows || []); setSearchOpportunityCount((data.report.queryOpportunities || []).length); setSearchReportLoaded(true); setSearchGeneratedAt(data.report.generatedAt || null); setSearchRefreshOptions({ property: data.report.property, dimension: data.report.dimension, startDate: data.report.startDate, endDate: data.report.endDate, country: data.report.country, compare: data.report.previousDateRange !== null }); setMessage(`${data.report.rowCount} rows from ${data.report.startDate} through ${data.report.endDate}; compared with the previous period.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load the Search Console report. Check that your property is connected."); } finally { setBusy(false); }
  }
  async function runAnalytics() {
    setBusy(true); setAnalyticsMessage("");
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/analytics`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ propertyId: analyticsPropertyId }) });
      const data = await readJson(response); if (!response.ok) throw new Error(data.error || "Could not load the Google Analytics report. Check that your GA4 property is connected.");
      setAnalyticsReport(data.report); setAnalyticsReportLoaded(true); setAnalyticsGeneratedAt(data.generatedAt || null); setAnalyticsRefreshOptions({ propertyId: data.propertyId, startDate: data.startDate, endDate: data.endDate }); setAnalyticsMessage(`GA4 Organic Search report loaded for ${data.report.dateRange.startDate} through ${data.report.dateRange.endDate}, compared with the prior period.`);
    } catch (error) { setAnalyticsMessage(error instanceof Error ? error.message : "Could not load the Google Analytics report. Check that your GA4 property is connected."); } finally { setBusy(false); }
  }
  async function loadMerchantAccounts() {
    setMerchantMessage("");
    const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/merchant-center`, { cache: "no-store" }); const data = await readJson(response);
    if (!response.ok) {
      const error = String(data.error || "Could not list Merchant Center accounts.");
      setMerchantNeedsRegistration(/not registered with the merchant account/i.test(error));
      throw new Error(error);
    }
    setMerchantNeedsRegistration(false);
    setMerchantAccounts(data.accounts || []); setMerchantAccountId((data.accounts || [])[0]?.name?.replace("accounts/", "") || "");
    if (!(data.accounts || []).length) setMerchantMessage("No Merchant Center accounts were found for the connected Google account.");
  }
  async function registerMerchantAccount() {
    setBusy(true); setMerchantMessage("");
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/merchant-center`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: merchantRegisterId.trim() }) });
      const data = await readJson(response); if (!response.ok) throw new Error(data.error || "Could not register with Merchant Center. Verify the account ID and that you are an admin of that account.");
      setMerchantNeedsRegistration(false); setMerchantMessage(data.message || "Registered.");
    } catch (error) { setMerchantMessage(error instanceof Error ? error.message : "Could not register with Merchant Center. Verify the account ID and that you are an admin of that account."); } finally { setBusy(false); }
  }
  async function runMerchantReport() {
    setBusy(true); setMerchantMessage("");
    try { const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/merchant-center`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: merchantAccountId }) }); const data = await readJson(response); if (!response.ok) throw new Error(data.error || "Could not load the Merchant Center report. Check your account connection and try again."); setMerchantRows(data.report.results || []); setMerchantReportLoaded(true); setMerchantGeneratedAt(data.generatedAt || null); setMessage(`Merchant report loaded for ${data.startDate} through ${data.endDate}.`); }
    catch (error) { setMerchantMessage(error instanceof Error ? error.message : "Could not load the Merchant Center report. Check your account connection and try again."); } finally { setBusy(false); }
  }
  async function loadBusinessAccounts() {
    if (businessAccountsRequest.current) return;
    businessAccountsRequest.current = true; setBusinessAccountsLoading(true);
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/business-profile`, { cache: "no-store" }); const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Could not load your Business Profile accounts. Check that your Google account is still connected.");
      const next = data.accounts || []; setBusinessAccounts(next); setBusinessAccount(next[0]?.name || ""); if (next[0]?.name) await loadBusinessLocations(next[0].name);
    } finally { businessAccountsRequest.current = false; setBusinessAccountsLoading(false); }
  }
  async function loadBusinessLocations(account: string) {
    if (!account) return;
    const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/business-profile?account=${encodeURIComponent(account)}`, { cache: "no-store" }); const data = await readJson(response);
    if (!response.ok) throw new Error(data.error || "Could not load locations for the selected Business Profile account.");
    const next = data.locations || []; setBusinessLocations(next); setBusinessLocation(next[0]?.name || "");
  }
  async function runBusinessReport() {
    setBusy(true); setMessage("");
    try { const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/business-profile`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locationName: businessLocation }) }); const data = await readJson(response); if (!response.ok) throw new Error(data.error || "Could not load the Business Profile report. Check your location selection and try again."); setBusinessSeries(data.report); setBusinessGeneratedAt(data.generatedAt || null); setMessage(`Business Profile report loaded through ${data.endDate.year}-${data.endDate.month}-${data.endDate.day}.`); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not load the Business Profile report. Check your location selection and try again."); } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!services.some((item) => item.service === "merchant_center" && item.status === "connected")) return;
    let active = true;
    fetch(`/api/sites/${encodeURIComponent(domain)}/merchant-center?savedReport=1`, { cache: "no-store" })
      .then(async (response) => { const data = await readJson(response); if (active && response.ok && data.latestReport) { setMerchantRows(data.latestReport.report?.results || []); setMerchantAccountId(String(data.latestReport.accountId || "")); setMerchantReportLoaded(true); setMerchantGeneratedAt(data.latestReport.generatedAt || null); setMerchantMessage(`Saved report restored${data.latestReport.generatedAt ? ` · last loaded ${new Date(data.latestReport.generatedAt).toLocaleString("en-IN")}` : ""}.`); } })
      .catch(() => undefined);
    return () => { active = false; };
  }, [domain, services]);
  useEffect(() => {
    if (!services.some((item) => item.service === "business_profile" && item.status === "connected")) return;
    let active = true;
    fetch(`/api/sites/${encodeURIComponent(domain)}/business-profile?savedReport=1`, { cache: "no-store" })
      .then(async (response) => { const data = await readJson(response); if (active && response.ok && data.latestReport) { setBusinessSeries(data.latestReport.report); setBusinessLocation(String(data.latestReport.locationName || "")); setBusinessGeneratedAt(data.latestReport.generatedAt || null); setMessage(`Saved Business Profile report restored${data.latestReport.generatedAt ? ` · last loaded ${new Date(data.latestReport.generatedAt).toLocaleString("en-IN")}` : ""}.`); } })
      .catch(() => undefined);
    return () => { active = false; };
  }, [domain, services]);

  async function autoRefreshSearchConsole() {
    if (!searchRefreshOptions) return;
    try {
      const options = { ...searchRefreshOptions, ...latestDateRange(searchRefreshOptions.startDate, searchRefreshOptions.endDate, 3) };
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/search-console`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(options) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Search Console refresh failed.");
      setRows(data.report.rows || []); setSearchComparison(data.report.comparisonRows || []); setSearchOpportunityCount((data.report.queryOpportunities || []).length);
      setProperty(data.report.property); setDimension(data.report.dimension); setSearchGeneratedAt(data.report.generatedAt || null);
      setSearchRefreshOptions({ property: data.report.property, dimension: data.report.dimension, startDate: data.report.startDate, endDate: data.report.endDate, country: data.report.country, compare: data.report.previousDateRange !== null });
      setMessage(`Search Console report automatically updated · ${new Date().toLocaleString("en-IN")}.`);
    } catch (error) {
      setMessage(`Automatic Search Console refresh failed; showing the saved report. ${error instanceof Error ? error.message : "Try refreshing manually."}`);
    }
  }

  async function autoRefreshAnalytics() {
    if (!analyticsRefreshOptions) return;
    try {
      const options = { ...analyticsRefreshOptions, ...latestDateRange(analyticsRefreshOptions.startDate, analyticsRefreshOptions.endDate, 1) };
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/analytics`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(options) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Analytics refresh failed.");
      setAnalyticsReport(data.report); setAnalyticsGeneratedAt(data.generatedAt || null);
      setAnalyticsRefreshOptions({ propertyId: data.propertyId, startDate: data.startDate, endDate: data.endDate });
      setAnalyticsMessage(`GA4 report automatically updated · ${new Date().toLocaleString("en-IN")}.`);
    } catch (error) {
      setAnalyticsMessage(`Automatic GA4 refresh failed; showing the saved report. ${error instanceof Error ? error.message : "Try refreshing manually."}`);
    }
  }

  async function autoRefreshMerchant() {
    if (!merchantAccountId) return;
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/merchant-center`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: merchantAccountId }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Merchant Center refresh failed.");
      setMerchantRows(data.report.results || []); setMerchantGeneratedAt(data.generatedAt || null);
      setMerchantMessage(`Merchant Center report automatically updated · ${new Date().toLocaleString("en-IN")}.`);
    } catch (error) {
      setMerchantMessage(`Automatic Merchant Center refresh failed; showing the saved report. ${error instanceof Error ? error.message : "Try refreshing manually."}`);
    }
  }

  async function autoRefreshBusinessProfile() {
    if (!businessLocation) return;
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/business-profile`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locationName: businessLocation }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Business Profile refresh failed.");
      setBusinessSeries(data.report); setBusinessGeneratedAt(data.generatedAt || null);
      setMessage(`Business Profile report automatically updated · ${new Date().toLocaleString("en-IN")}.`);
    } catch (error) {
      setMessage(`Automatic Business Profile refresh failed; showing the saved report. ${error instanceof Error ? error.message : "Try refreshing manually."}`);
    }
  }

  useSavedReportAutoRefresh(searchGeneratedAt, autoRefreshSearchConsole);
  useSavedReportAutoRefresh(analyticsGeneratedAt, autoRefreshAnalytics);
  useSavedReportAutoRefresh(merchantGeneratedAt, autoRefreshMerchant);
  useSavedReportAutoRefresh(businessGeneratedAt, autoRefreshBusinessProfile);

  const connectedCount = services.filter((item) => item.status === "connected" && !item.checkFailed).length + (bing?.connected && !bing.checkFailed ? 1 : 0);
  const verificationUnavailable = servicesFailed || services.some((item) => item.checkFailed) || Boolean(bing?.failed || bing?.checkFailed);
  const bingStatus = !bing ? "Checking…" : bing.failed || bing.checkFailed ? "Could not verify now" : bing.needsReconnect ? "Reconnect required — key rejected or verified site missing" : bing.connected ? `Connected${bing.siteUrl ? ` to ${bing.siteUrl}` : ""}` : "Not connected";
  return <details className="google-data-card"><summary><span className="google-card-icon"><BarChart3 size={17} /></span><span className="google-card-title"><strong>Google &amp; Bing integrations</strong><small>Search Console, Analytics, Merchant Center, Business Profile and Bing</small></span><span className="google-card-status" data-connected={connectedCount > 0}>{connectedCount > 0 ? `${connectedCount} connected` : !servicesLoaded || !bing ? "Checking…" : verificationUnavailable ? "Verification unavailable" : "Not connected"}</span><ChevronDown className="google-card-chevron" size={16} aria-hidden="true" /></summary>
    <div className="google-data-content"><p>Connect Google and Bing data for this website. Google access is approved on Google&apos;s consent screen; Bing uses your Bing Webmaster Tools API key. Saved reports refresh automatically once a day after the first run; Google may delay newly reported data.</p>
      <div className="google-service-list">{services.map((item) => <article key={item.service}><div><strong>{item.label}</strong><small>{item.status === "reconnect_required" ? "Reconnect required — Google rejected the saved sign-in" : item.checkFailed ? "Could not verify now — try again later" : item.status === "connected" ? `Connected${item.providerEmail ? ` as ${item.providerEmail}` : ""}` : "Not connected"}</small></div>{canConnect ? <a href={`/api/integrations/google/${item.service}/authorize?domain=${encodeURIComponent(domain)}`}>{item.status === "connected" || item.status === "reconnect_required" ? "Reconnect" : "Connect"} <ExternalLink size={12} /></a> : <small>{item.status === "connected" ? "Available" : "Admin access required"}</small>}</article>)}<article><div><strong>Bing Webmaster Tools</strong><small>{bingStatus}</small></div>{canConnect || bing?.connected ? <Link href={`/dashboard/bing?site=${encodeURIComponent(domain)}`}>{bing?.connected ? "Manage" : bing?.needsReconnect ? "Reconnect" : "Connect"} <ArrowRight size={12} aria-hidden="true" /></Link> : <small>Admin access required</small>}</article></div>
      {services.some((item) => item.service === "search_console" && item.status === "connected") && <div className="google-search-report"><div className="google-report-controls"><label>Property<select value={property} onChange={(event) => setProperty(event.target.value)}>{properties.map((item) => <option value={item.siteUrl} key={item.siteUrl}>{item.siteUrl}</option>)}</select></label><label>Group by<select value={dimension} onChange={(event) => setDimension(event.target.value)}>{["query", "page", "country", "device", "date"].map((item) => <option key={item}>{item}</option>)}</select></label><button type="button" disabled={busy || !property} onClick={runReport}>{busy ? <LoaderCircle className="site-spin" size={13} /> : <RefreshCw size={13} />} {searchReportLoaded ? "Refresh Search Console report" : "Run Search Console report"}</button></div>
        {propertiesLoaded && !properties.length && <p className="google-data-message">No Search Console property for <strong>{domain}</strong> was found in the connected Google account.{otherProperties.length ? ` This account can see: ${otherProperties.join(", ")}.` : " This account has no verified Search Console properties."} Add and verify {domain} in Google Search Console (or ask its owner to add this account as a user), then reload this page.</p>}
        {property && <GoogleIndexingPanel key={property} domain={domain} property={property} siteUrl={property.startsWith("http") ? property : `https://${domain}/`} canManage={canConnect} />}
        {searchOpportunityCount > 0 && dimension === "query" && <p className="google-data-message">{searchOpportunityCount} queries have at least 100 impressions and an average position between 4 and 20. Treat these as review candidates, not guaranteed ranking gains.</p>}
        {!!rows.length && <div className="google-report-table-wrap"><table className="google-report-table"><thead><tr><th>{dimension}</th><th>Clicks</th><th>Clicks vs prior</th><th>Impressions</th><th>CTR</th><th>Position</th></tr></thead><tbody>{rows.map((row, index) => { const comparison = searchComparison.find((item) => item.keys.join("\u0000") === (row.keys || []).join("\u0000")); const change = comparison?.clicks.changePercent; return <tr key={`${row.keys?.join("-")}-${index}`}><td>{row.keys?.join(" · ") || "—"}</td><td>{row.clicks ?? "—"}</td><td>{change === null || change === undefined ? "No prior baseline" : `${change > 0 ? "+" : ""}${change.toFixed(1)}%`}</td><td>{row.impressions ?? "—"}</td><td>{typeof row.ctr === "number" ? `${(row.ctr * 100).toFixed(1)}%` : "—"}</td><td>{typeof row.position === "number" ? row.position.toFixed(1) : "—"}</td></tr>; })}</tbody></table></div>}
      </div>}
      {services.some((item) => item.service === "analytics" && item.status === "connected") && <div className="google-search-report"><div className="google-report-controls"><label>GA4 property{analyticsProperties.length ? <select value={analyticsProperties.find((item) => item.property.endsWith(`/${analyticsPropertyId}`))?.property || ""} onChange={(event) => setAnalyticsPropertyId(event.target.value.split("/").at(-1) || "")}>{analyticsProperties.map((item) => <option value={item.property} key={item.property}>{item.displayName} · {item.property.split("/").at(-1)}</option>)}</select> : <input inputMode="numeric" value={analyticsPropertyId} onChange={(event) => setAnalyticsPropertyId(event.target.value)} placeholder="123456789" />}</label><button type="button" disabled={busy || !analyticsPropertyId} onClick={runAnalytics}>{busy ? <LoaderCircle className="site-spin" size={13} /> : <RefreshCw size={13} />} {analyticsReportLoaded ? "Refresh Analytics report" : "Run Analytics report"}</button></div>
        {analyticsMessage && <p className="google-data-message" role="status">{analyticsMessage}</p>}
        {analyticsReport?.comparison && <div className="google-report-table-wrap"><table className="google-report-table"><thead><tr><th>Organic Search metric</th><th>Current period</th><th>Previous period</th><th>Change</th></tr></thead><tbody>{["sessions", "activeUsers", "screenPageViews", "conversions", "engagedSessions", "engagementRate"].map((metric) => { const item = analyticsReport.comparison?.[metric]; return <tr key={metric}><td>{metric === "activeUsers" ? "Active users" : metric === "screenPageViews" ? "Page views" : metric === "engagedSessions" ? "Engaged sessions" : metric === "engagementRate" ? "Engagement rate" : metric === "conversions" ? "Conversions" : "Sessions"}</td><td>{metric === "engagementRate" ? `${((item?.current || 0) * 100).toFixed(1)}%` : (item?.current ?? "—")}</td><td>{metric === "engagementRate" ? `${((item?.previous || 0) * 100).toFixed(1)}%` : (item?.previous ?? "—")}</td><td>{item?.changePercent === null || item?.changePercent === undefined ? "No prior baseline" : `${item.changePercent > 0 ? "+" : ""}${item.changePercent.toFixed(1)}%`}</td></tr>; })}</tbody></table></div>}
        {analyticsReport?.rows?.length ? <div className="google-report-table-wrap"><table className="google-report-table"><thead><tr><th>Date</th><th>Active users</th><th>Sessions</th><th>Page views</th><th>Conversions</th><th>Engaged sessions</th><th>Engagement rate</th></tr></thead><tbody>{analyticsReport.rows.map((row, index) => <tr key={index}><td>{row.dimensionValues?.[0]?.value || "—"}</td>{row.metricValues?.map((value, metricIndex) => <td key={metricIndex}>{metricIndex === 5 && value.value ? `${(Number(value.value) * 100).toFixed(1)}%` : value.value ?? "—"}</td>)}</tr>)}</tbody></table></div> : null}
        {!!analyticsReport?.landingPages?.length && <div className="google-report-table-wrap"><strong>Organic landing pages</strong><table className="google-report-table"><thead><tr><th>Landing page</th><th>Active users</th><th>Sessions</th><th>Engaged sessions</th><th>Engagement rate</th><th>Conversions</th></tr></thead><tbody>{analyticsReport.landingPages.slice(0, 100).map((row, index) => <tr key={index}><td>{row.dimensionValues?.[0]?.value || "—"}</td>{row.metricValues?.map((value, metricIndex) => <td key={metricIndex}>{metricIndex === 3 && value.value ? `${(Number(value.value) * 100).toFixed(1)}%` : value.value ?? "—"}</td>)}</tr>)}</tbody></table></div>}
      </div>}
      {services.some((item) => item.service === "merchant_center" && item.status === "connected") && <div className="google-search-report"><div className="google-report-controls"><button type="button" onClick={() => loadMerchantAccounts().catch((error) => setMerchantMessage(error.message))}>Load Merchant accounts</button>{merchantNeedsRegistration && <><label>Merchant Center account ID<input inputMode="numeric" value={merchantRegisterId} onChange={(event) => setMerchantRegisterId(event.target.value)} placeholder="1234567890" /></label><button type="button" disabled={busy || !/^\d{1,30}$/.test(merchantRegisterId.trim())} onClick={registerMerchantAccount}>{busy ? "Registering…" : "Register this app"}</button></>}{!!merchantAccounts.length && <><label>Account<select value={merchantAccountId} onChange={(event) => setMerchantAccountId(event.target.value)}>{merchantAccounts.map((item) => <option key={item.name} value={item.name.replace("accounts/", "")}>{item.accountName || item.name}</option>)}</select></label><button type="button" disabled={busy || !merchantAccountId} onClick={runMerchantReport}>{busy ? "Loading…" : merchantReportLoaded ? "Refresh product report" : "Run product report"}</button></>}</div>{merchantNeedsRegistration && <p className="google-data-message">Google requires a one-time link between this app and your Merchant Center account. Enter your account ID (top-right of Merchant Center, next to your business name) and click Register this app. You must be an admin of that account.</p>}{merchantMessage && <p className="google-data-message" role="status">{merchantMessage}</p>}{!!merchantRows.length && <div className="google-report-table-wrap"><table className="google-report-table"><thead><tr><th>Date</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Conversions</th></tr></thead><tbody>{merchantRows.map((item, index) => { const row = item.productPerformanceView || {}; const date = row.date; return <tr key={index}><td>{date ? `${date.year}-${date.month}-${date.day}` : "—"}</td><td>{row.clicks ?? "—"}</td><td>{row.impressions ?? "—"}</td><td>{typeof row.clickThroughRate === "number" ? `${(row.clickThroughRate * 100).toFixed(1)}%` : "—"}</td><td>{row.conversions ?? "—"}</td></tr>; })}</tbody></table></div>}</div>}
      {services.some((item) => item.service === "business_profile" && item.status === "connected") && (
        <div className="google-search-report">
          <div className="google-report-controls">
            <button type="button" disabled={businessAccountsLoading} onClick={() => loadBusinessAccounts().catch((error) => setMessage(error.message))}>
              {businessAccountsLoading ? "Loading accounts…" : "Load Business Profile accounts"}
            </button>
            {!!businessAccounts.length && <label>Account<select value={businessAccount} onChange={(event) => { setBusinessAccount(event.target.value); loadBusinessLocations(event.target.value).catch((error) => setMessage(error.message)); }}>{businessAccounts.map((item) => <option key={item.name} value={item.name}>{item.accountName || item.name}</option>)}</select></label>}
            {!!businessLocations.length && (
              <>
                <label>Location<select value={businessLocation} onChange={(event) => setBusinessLocation(event.target.value)}>{businessLocations.map((item) => <option key={item.name} value={item.name}>{item.title || item.name}</option>)}</select></label>
                <button type="button" disabled={busy || !businessLocation} onClick={runBusinessReport}>{busy ? "Loading…" : businessSeries ? "Refresh performance report" : "Run performance report"}</button>
              </>
            )}
          </div>
          {businessSeries && <pre className="google-business-json">{JSON.stringify(businessSeries, null, 2)}</pre>}
        </div>
      )}
      {message && <p className="google-data-message" role="status">{message}</p>}
    </div>
  </details>;
}
