type Band = { label: string; count: number; added: number; lost: number; previous: number };
export type Rankings = { bands: Band[]; improved: number; declined: number };

const COLORS = ["#f4b62f", "#4b47a8", "#7c86e8", "#b4bdf6", "#d9defa"];

/** Stacked keyword counts for the previous and current period, with movement into and out of each top band. */
export function RankingsDistribution({ labels, previous, current, rankings, dates }: { labels: string[]; previous: number[]; current: number[]; rankings?: Rankings; dates: [string, string] }) {
  const columns = [previous, current];
  const max = Math.max(1, ...columns.map((values) => values.reduce((sum, value) => sum + value, 0)));
  return <div className="gin-grid is-wide">
    <article className="gin-card">
      <h3>Rankings distribution</h3>
      <p>{labels.map((label, index) => <span key={label} style={{ marginRight: 12, whiteSpace: "nowrap" }}><i aria-hidden="true" style={{ display: "inline-block", width: 10, height: 10, marginRight: 4, background: COLORS[index] }} />#{label}</span>)}</p>
      <div style={{ display: "flex", justifyContent: "space-around", alignItems: "flex-end", height: 240, gap: 24 }}>
        {columns.map((values, column) => {
          const total = values.reduce((sum, value) => sum + value, 0);
          return <div key={column} style={{ flex: 1, maxWidth: 180, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", textAlign: "center" }} role="img" aria-label={`${dates[column]}: ${labels.map((label, index) => `positions ${label}, ${values[index]} keywords`).join("; ")}`}>
            <strong>{total.toLocaleString("en-IN")}</strong>
            <div style={{ display: "flex", flexDirection: "column-reverse", height: `${(total / max) * 80}%` }}>
              {values.map((value, index) => value > 0 && <div key={labels[index]} title={`#${labels[index]}: ${value}`} style={{ flexGrow: value, background: COLORS[index] }} />)}
            </div>
            <small>{dates[column]}</small>
          </div>;
        })}
      </div>
    </article>
    <article className="gin-card">
      <h3>Keywords</h3>
      {!rankings ? <p className="gin-empty">Select Refresh report to calculate new and lost keywords.</p> : <>
        <table className="gin-table"><thead><tr><th>Band</th><th>Keywords</th><th>Previous</th><th>New</th><th>Lost</th></tr></thead><tbody>
          {rankings.bands.map((band) => <tr key={band.label}><td>{band.label}</td><td><strong>{band.count}</strong></td><td>{band.previous}</td><td><em className={band.added ? "is-up" : ""}>{band.added}</em></td><td><em className={band.lost ? "is-down" : ""}>{band.lost}</em></td></tr>)}
        </tbody></table>
        <p>Improved <em className="is-up">{rankings.improved}</em> · Declined <em className="is-down">{rankings.declined}</em></p>
      </>}
    </article>
  </div>;
}
