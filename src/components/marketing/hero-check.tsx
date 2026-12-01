import { ArrowRight } from "lucide-react";

const issues = ["Meta description is missing", "2 images have no alt text", "Page can be indexed"];

/** Opens the free checker with the address filled in, above a clearly labelled example of a result. */
export function HeroCheck() {
  return <div className="hero-check">
    <form action="/free-seo-check" method="get">
      <label htmlFor="hero-check-url" className="sr-only">Your page address</label>
      <input id="hero-check-url" name="url" type="text" inputMode="url" autoComplete="url" placeholder="yourwebsite.com" maxLength={2048} required />
      <button type="submit">Check my page free <ArrowRight size={15} aria-hidden="true" /></button>
    </form>
    <figure className="hero-example" role="img" aria-label="Example result: SEO score 82 out of 100, with a missing meta description, two images without alt text, and a page that can be indexed.">
      <figcaption aria-hidden="true"><span>Example result</span><code>example.com/services</code></figcaption>
      <div className="hero-example-body" aria-hidden="true">
        <div className="hero-example-score"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19" /><circle cx="22" cy="22" r="19" pathLength="100" /></svg><strong>82</strong><small>SEO score</small></div>
        <ul>{issues.map((issue, index) => <li key={issue} className={index === 2 ? "is-good" : ""}>{issue}</li>)}</ul>
      </div>
    </figure>
  </div>;
}
