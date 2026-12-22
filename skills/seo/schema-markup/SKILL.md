---
name: schema-markup
description: "Create and validate JSON-LD structured data (Organization, LocalBusiness, Article, Product, FAQPage, BreadcrumbList). Use for schema and rich-result work."
license: Apache-2.0
metadata:
  author: seo-studio
  version: "1.0"
---

# Schema Markup

## Workflow
1. Call `verify_change` with the page URL to see schema types already present and `get_audit_issues` for `schema.missing`.
2. Choose only types that match visible page content. Fill properties from real site data; leave out anything unknown.
3. Validate with the bundled script: `run_skill_script` name `schema-markup`, script `scripts/validate_jsonld.mjs`, passing the JSON-LD as the input file `input.json`.
4. Create `propose_change` (kind `schema`) with the validated JSON-LD and verify the live page afterwards.

## Rules
- Use only data returned by SEO Studio tools. State the source and date of every figure. If a source is not connected or returned nothing, say so; never estimate, invent or round up metrics.
- Never promise rankings, traffic or citations.
- Changes to a website are proposed with `propose_change` and wait for the user's approval in SEO Studio. Never claim a change is live until `verify_change` confirms it.

See [references/jsonld-templates.md](references/jsonld-templates.md).
