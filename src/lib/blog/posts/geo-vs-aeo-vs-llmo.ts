import type { BlogPost } from "@/lib/blog/types";

export const geoVsAeoVsLlmo: BlogPost = {
  slug: "geo-vs-aeo-vs-llmo",
  title: "GEO vs AEO vs LLMO vs SEO: What Actually Differs",
  metaTitle: "GEO vs AEO vs LLMO vs SEO Explained",
  description: "GEO vs AEO vs LLMO vs SEO in plain words: what each term means, where they overlap, and which tasks are worth doing for AI answers.",
  excerpt: "Four labels, mostly one job. What each term means, and the few tasks that are different when the reader is an AI answer.",
  category: "AI search (GEO)",
  primaryKeyword: "llmo vs geo",
  keywords: ["llmo vs geo", "llmo vs seo", "geo vs seo", "aeo vs geo", "answer engine optimization", "generative engine optimization", "large language model optimization"],
  publishedAt: "2026-12-04",
  updatedAt: "2026-12-04",
  takeaways: [
    "These are working labels, not official standards, and people use them differently.",
    "SEO is the base: a page that cannot be crawled and indexed is unlikely to be cited.",
    "The extra work for AI answers is mostly clear answers, a recognisable brand and sources others trust.",
  ],
  body: [
    { type: "p", text: "**SEO** aims to rank pages in search results. **AEO**, **GEO** and **LLMO** are newer labels for appearing inside answers written by software. No standards body defines them, so treat the differences below as common usage." },
    { type: "table", head: ["Term", "Stands for", "Aim", "How you would check it"], rows: [
      ["SEO", "Search engine optimization", "Rank in search results", "Positions and clicks in Search Console"],
      ["AEO", "Answer engine optimization", "Be the direct answer to a question", "Featured snippets and answer boxes"],
      ["GEO", "Generative engine optimization", "Be cited in AI-written search answers", "Whether AI answers link to you"],
      ["LLMO", "Large language model optimization", "Be known and described correctly by AI models", "Whether assistants mention you accurately"],
    ] },
    { type: "h2", id: "llmo-vs-geo", text: "LLMO vs GEO: what is the difference?" },
    { type: "p", text: "In common use, **GEO** is about answers that search the web and cite sources, so the page and the link matter. **LLMO** is wider: how a model describes your brand, including when it answers without searching. GEO work shows up as citations. LLMO work shows up as correct mentions, which depend heavily on what other websites say about you." },
    { type: "h2", id: "llmo-vs-seo", text: "LLMO vs SEO: do you need both?" },
    { type: "p", text: "You need SEO first. Google states that [no special optimization is required to appear in its AI features](https://developers.google.com/search/docs/appearance/ai-features) beyond following good search practice. What LLMO adds is attention to your identity: one consistent name, a clear description, and mentions on sites other than your own." },
    { type: "h2", id: "tasks", text: "Which tasks are worth doing?" },
    { type: "ol", items: [
      "Let crawlers in: check `robots.txt` for AI crawlers you want, such as those listed in [OpenAI's crawler documentation](https://platform.openai.com/docs/bots).",
      "Answer the question in the first sentences under a question heading, then give detail.",
      "State who you are with Organization structured data and consistent profiles. See [Google's structured data introduction](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data).",
      "Show authors and dates, and link to primary sources.",
      "Earn mentions and links from relevant websites.",
      "Optionally publish [an llms.txt file](https://llmstxt.org/). It is a proposal, and engines are not required to use it.",
    ] },
    { type: "callout", title: "Measure before you believe", text: "Ask the same customer questions in several AI assistants and record whether you are mentioned and cited. One answer on one day is only a sample." },
    { type: "p", text: "To test your own pages, follow [the AI search readiness check](/blog/check-ai-search-readiness-geo-aeo-llmo) and the [technical SEO audit checklist](/blog/technical-seo-audit-checklist)." },
  ],
  faqs: [
    { question: "Is LLMO the same as GEO?", answer: "They overlap and are often used for the same thing. Where people separate them, GEO means being cited in AI search answers and LLMO means being known and described correctly by AI models." },
    { question: "Will SEO be replaced by GEO?", answer: "AI answers that search the web still rely on pages that can be crawled and understood, so search basics remain necessary." },
    { question: "Can anyone guarantee that AI will recommend my business?", answer: "No. Assistants choose their own sources and their answers change." },
  ],
  related: ["check-ai-search-readiness-geo-aeo-llmo", "technical-seo-audit-checklist", "how-to-track-keyword-rankings"],
};
