"use client";

export type ListedCompetitor = { domain: string; name: string; reason: string; visibility: number | null; sharedKeywords: string[] };

/** Competitors ordered by how visible they are in the searched topics. */
export function CompetitorList({ items, selected, onSelect }: { items: ListedCompetitor[]; selected: string; onSelect: (domain: string) => void }) {
  const sorted = [...items].sort((a, b) => (b.visibility ?? -1) - (a.visibility ?? -1) || b.sharedKeywords.length - a.sharedKeywords.length);
  const mostTopics = Math.max(0, ...sorted.map((item) => item.sharedKeywords.length));
  const relevant = mostTopics ? sorted.find((item) => item.sharedKeywords.length === mostTopics)?.domain : undefined;
  const leader = sorted[0]?.visibility ? sorted[0].domain : undefined;
  return <section className="cp-list" aria-label="Competitors">
    <header><strong>Competitors</strong><span>Sorted by visibility</span></header>
    <ul>{sorted.map((item) => <li key={item.domain}>
      <button type="button" aria-pressed={item.domain === selected} onClick={() => onSelect(item.domain)}>
        <span className="cp-list-icon" aria-hidden="true">{item.name.charAt(0)}</span>
        <span>
          <span className="cp-list-name">{item.name}{item.domain === relevant && <em>Most relevant</em>}{item.domain === leader && <em>SEO leader</em>}</span>
          <small>{item.name === item.domain ? "" : `${item.domain} · `}{item.reason || "Added by you"}</small>
        </span>
        <span className="cp-list-score">{item.visibility ?? "—"}</span>
      </button>
    </li>)}</ul>
    <p className="cp-list-note">Visibility is out of 100: how high a site ranks across the searched topics. It is not a traffic estimate.</p>
  </section>;
}
