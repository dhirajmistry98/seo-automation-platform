import type { BlogPost } from "@/lib/blog/types";

export const trackKeywordRankings: BlogPost = {
  slug: "how-to-track-keyword-rankings",
  title: "How to Track Keyword Rankings (Free and Paid Methods)",
  metaTitle: "How to Track Keyword Rankings",
  description: "How to track keyword rankings with Google Search Console, manual checks or a rank tracker, which numbers to watch, and what a position change means.",
  excerpt: "Where ranking numbers come from, how to read them, and a simple weekly routine that leads to action.",
  category: "Research & rankings",
  primaryKeyword: "how to track keyword rankings",
  keywords: ["how to track keyword rankings", "keyword rank tracking", "check Google rankings", "average position Search Console"],
  publishedAt: "2026-12-03",
  updatedAt: "2026-12-03",
  takeaways: [
    "Google Search Console is a free source of your real average position for the searches that showed your site.",
    "A rank tracker checks chosen searches on a schedule, which suits competitor comparison.",
    "Watch trends over weeks. A single position on a single day tells you little.",
  ],
  body: [
    { type: "p", text: "**Tracking keyword rankings** means recording where your pages appear for the searches you care about, and how that changes. Results differ by country, device and person, so every method gives a view of rankings rather than one true number." },
    { type: "h2", id: "choose", text: "Which searches should you track?" },
    { type: "ul", items: [
      "Searches that already show your site, especially where you are close to the first page.",
      "Searches that describe what you sell, as a customer would type them.",
      "A few brand searches, so you notice if another site takes your place for your own name.",
    ] },
    { type: "h2", id: "methods", text: "Three ways to track rankings" },
    { type: "table", head: ["Method", "Good for", "Limits"], rows: [
      ["Google Search Console", "Free, real data about your own site", "Average positions only, a few days delayed, no competitors"],
      ["Manual search", "A quick look at the current results page", "Slow, and affected by your location and history"],
      ["Rank tracking tool", "Scheduled checks and competitor comparison", "Usually paid, and samples one location and device at a time"],
    ] },
    { type: "h2", id: "search-console", text: "How to check positions in Search Console" },
    { type: "ol", items: [
      "Open the [Performance report](https://support.google.com/webmasters/answer/7576553) for your website.",
      "Turn on **Average position** along with clicks and impressions.",
      "Look at the Queries tab, then filter by country and device to match your market.",
      "Select a query, then open the Pages tab to see which page ranks for it.",
      "Compare with the previous period to see what moved.",
    ] },
    { type: "callout", title: "Average position is an average", text: "It combines many searches. A page can be near the top for some people and much lower for others." },
    { type: "h2", id: "act", text: "What to do with the numbers" },
    { type: "ul", items: [
      "**Positions 4 to 20 with many impressions:** improve the ranking page: answer the question better, tighten the title, add internal links.",
      "**High position but few clicks:** rewrite the title and description.",
      "**Falling position:** check what changed on your page and what now ranks above it.",
      "**Two pages for one search:** combine them or give each a clear, different purpose.",
    ] },
    { type: "h2", id: "routine", text: "A simple weekly routine" },
    { type: "p", text: "Pick one day. Note the position, clicks and impressions for your tracked searches, choose one page to improve, and record the date of the change. After a few weeks you can see which changes mattered. SEO Studio can save these reports from Search Console: see [keyword research and rank tracking](/blog/keyword-research-and-rank-tracking)." },
  ],
  faqs: [
    { question: "Can I track keyword rankings for free?", answer: "Yes. Google Search Console is free and shows average position, clicks and impressions for searches that showed your site." },
    { question: "Why do I see a different position from my tool?", answer: "Results vary by location, device, language, time and history, and tools and Search Console measure in different ways." },
    { question: "How often should I check rankings?", answer: "Weekly is enough for most sites. Daily changes are often normal movement." },
  ],
  related: ["keyword-research-and-rank-tracking", "technical-seo-audit-checklist", "connect-google-search-console-and-ga4"],
};
