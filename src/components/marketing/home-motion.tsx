"use client";

import { useEffect } from "react";

const TARGETS = [".landing-section-intro", ".landing-sp-head", ".landing-sp-card", ".landing-svc-card", ".landing-principle", ".landing-marketplace-directory", ".landing-marketplace-start article", ".landing-capability", ".landing-workflow-steps li", ".landing-integrations-layout > :last-child", ".landing-faq-list", ".landing-guidance-grid li"].join(",");

/**
 * Fades sections in as they are scrolled to. Content is visible without JavaScript: only elements
 * still below the screen are hidden, and nothing moves when the visitor prefers reduced motion.
 */
export function HomeMotion() {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const waiting = Array.from(document.querySelectorAll<HTMLElement>(TARGETS)).filter((element) => element.getBoundingClientRect().top > window.innerHeight);
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        observer.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -8% 0px" });
    for (const element of waiting) {
      const position = Array.from(element.parentElement?.children ?? []).indexOf(element);
      element.style.setProperty("--reveal-delay", `${Math.max(0, position % 5) * 90}ms`);
      element.classList.add("will-reveal");
      observer.observe(element);
    }
    return () => { observer.disconnect(); for (const element of waiting) element.classList.remove("will-reveal", "is-in"); };
  }, []);
  return null;
}
