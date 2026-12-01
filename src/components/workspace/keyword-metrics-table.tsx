type Metrics = { volume: number | null; difficulty: number | null; cpc: number | null; intent: string | null };

const show = (value: number | null | undefined, format: (n: number) => string = (n) => n.toLocaleString("en")) => (typeof value === "number" ? format(value) : "—");

/** Every keyword and idea that has provider figures, highest volume first. */
export function KeywordMetricsTable({ rows, sample }: { rows: Array<Record<string, unknown>>; sample: boolean }) {
  const all = new Map<string, Metrics>();
  for (const row of rows) for (const [keyword, metrics] of Object.entries((row.metrics ?? {}) as Record<string, Metrics>)) all.set(keyword, metrics);
  if (!all.size) return null;
  return <div className="research-table-wrap">
    {sample && <p className="research-error" role="status">Sample data from the DataForSEO sandbox. These figures are not real.</p>}
    <table className="research-table"><thead><tr><th>Keyword idea</th><th>Searches a month</th><th title="0 is easiest, 100 is hardest">Difficulty</th><th title="Average ad cost per click, US dollars">CPC</th><th>Intent</th></tr></thead>
      <tbody>{[...all].sort((a, b) => (b[1].volume ?? -1) - (a[1].volume ?? -1)).map(([keyword, m]) => <tr key={keyword}><td>{keyword}</td><td>{show(m.volume)}</td><td>{show(m.difficulty)}</td><td>{show(m.cpc, (n) => `$${n.toFixed(2)}`)}</td><td>{m.intent ?? "—"}</td></tr>)}</tbody></table>
    <p className="research-data-note">Search volume, difficulty, cost per click and intent are estimates from DataForSEO, saved for up to 30 days.</p>
  </div>;
}
