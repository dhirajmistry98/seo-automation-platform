"use client";

import { useState } from "react";
import Link from "next/link";
import type { buildIdeas } from "@/lib/seo/ideas";

const COLORS: Record<string, string> = { "Technical SEO": "#e8a100", Indexing: "#5b5bd6", "Titles and descriptions": "#2cbf8f", Content: "#d94fc4", "Internal links": "#a06ee8", "Structured data": "#4b8be8", Other: "#6f7785" };

/** A donut of open improvement ideas. Choosing a category lists its ideas. */
export function IdeasCard({ ideas }: { ideas: ReturnType<typeof buildIdeas> }) {
  const [selected, setSelected] = useState("");
  const category = ideas.categories.find((item) => item.name === selected) ?? ideas.categories[0];
  const R = 46, C = 2 * Math.PI * R;
  // Where each slice starts: the total length of the slices before it.
  const slices = ideas.categories.map((item, index) => ({ ...item, length: (item.count / ideas.total) * C, offset: (ideas.categories.slice(0, index).reduce((sum, other) => sum + other.count, 0) / ideas.total) * C }));
  return <div className="ideas">
    <svg viewBox="0 0 120 120" role="img" aria-label={`${ideas.total} improvement ideas: ${ideas.categories.map((item) => `${item.name} ${item.count}`).join(", ")}`}>
      {slices.map((item) => <circle key={item.name} cx="60" cy="60" r={R} fill="none" stroke={COLORS[item.name]} strokeWidth="18" strokeDasharray={`${item.length} ${C - item.length}`} strokeDashoffset={-item.offset} transform="rotate(-90 60 60)"><title>{`${item.name}: ${item.count}`}</title></circle>)}
      <text className="ideas-total" x="60" y="58" textAnchor="middle">{ideas.total}</text>
      <text className="ideas-caption" x="60" y="72" textAnchor="middle">{ideas.total === 1 ? "idea" : "ideas"}</text>
      {ideas.pages > 0 && <text className="ideas-caption" x="60" y="82" textAnchor="middle">for {ideas.pages} {ideas.pages === 1 ? "page" : "pages"}</text>}
    </svg>
    <ul className="ideas-legend">{ideas.categories.map((item) => <li key={item.name}><button type="button" aria-pressed={item.name === category?.name} onClick={() => setSelected(item.name)}><i style={{ background: COLORS[item.name] }} aria-hidden="true" />{item.name}<b>{item.count}</b></button></li>)}</ul>
    {category && <div className="ideas-detail"><h4>{category.name}</h4><ul>{category.items.slice(0, 8).map((item) => <li key={item.title}><span>{item.title}</span><b>{item.count} {item.count === 1 ? "page" : "pages"}</b></li>)}</ul><Link href="/dashboard/tools/action-plan">See how to fix them</Link></div>}
  </div>;
}
