// Validates a JSON-LD file: syntax, @context, @type and required properties for common schema.org types.
// Usage: node scripts/validate_jsonld.mjs input.json   (prints a JSON report, exits 1 when invalid)
import { readFileSync } from "node:fs";
const REQUIRED = {
  Organization: ["name", "url"], LocalBusiness: ["name", "address"], Article: ["headline", "author", "datePublished"],
  Product: ["name"], FAQPage: ["mainEntity"], BreadcrumbList: ["itemListElement"], WebSite: ["name", "url"], Person: ["name"],
};
const file = process.argv[2] || "input.json";
const errors = [], warnings = [], types = [];
let data;
try { data = JSON.parse(readFileSync(file, "utf8")); } catch (e) { console.log(JSON.stringify({ valid: false, errors: ["Not valid JSON: " + e.message], warnings, types })); process.exit(1); }
const nodes = Array.isArray(data) ? data : data["@graph"] ? data["@graph"] : [data];
if (!(Array.isArray(data) ? data : [data]).some((n) => String(n["@context"] || "").includes("schema.org")) && !data["@context"]) errors.push("Missing @context (use https://schema.org).");
for (const node of nodes) {
  const type = [].concat(node["@type"] || []);
  if (!type.length) { errors.push("A node has no @type."); continue; }
  for (const t of type) {
    types.push(t);
    const required = REQUIRED[t];
    if (!required) { warnings.push(`No built-in rules for @type ${t}.`); continue; }
    for (const key of required) if (node[key] === undefined || node[key] === "" || (Array.isArray(node[key]) && !node[key].length)) errors.push(`${t}: missing required property "${key}".`);
  }
}
console.log(JSON.stringify({ valid: errors.length === 0, errors, warnings, types }));
process.exit(errors.length ? 1 : 0);
