/** Fields Google requires for a few common rich-result types. Returns one line per incomplete item. */
type Node = Record<string, unknown>;
const has = (node: Node, key: string) => node[key] !== undefined && node[key] !== null && node[key] !== "";
const types = (node: Node) => ([] as unknown[]).concat(node["@type"] ?? []).map(String);

function missingFields(node: Node, type: string): string[] {
  const need = (...keys: string[]) => keys.filter((key) => !has(node, key));
  if (type === "Product") return [...need("name"), ...(["offers", "review", "aggregateRating"].some((key) => has(node, key)) ? [] : ["offers, review or aggregateRating"])];
  if (type === "VideoObject") return need("name", "thumbnailUrl", "uploadDate");
  if (type === "Offer") return has(node, "price") || has(node, "priceSpecification") ? [] : ["price"];
  if (type === "AggregateRating") return [...need("ratingValue"), ...(has(node, "ratingCount") || has(node, "reviewCount") ? [] : ["ratingCount or reviewCount"])];
  if (type === "Review") return need("author", "reviewRating");
  if (type === "BreadcrumbList") return ([] as unknown[]).concat(node.itemListElement ?? []).some((item) => {
    const entry = (item ?? {}) as Node;
    return !has(entry, "position") || !(has(entry, "name") || has((entry.item ?? {}) as Node, "name"));
  }) || !has(node, "itemListElement") ? ["position and name on every list item"] : [];
  return [];
}

export function incompleteSchema(blocks: string[]) {
  const found: string[] = [];
  let seen = 0;
  const visit = (value: unknown, depth: number) => {
    if (depth > 8 || seen > 500 || !value || typeof value !== "object") return;
    if (Array.isArray(value)) { for (const item of value) visit(item, depth + 1); return; }
    const node = value as Node;
    seen += 1;
    // A node holding only @type and @id points at an item described elsewhere.
    if (Object.keys(node).some((key) => !key.startsWith("@"))) for (const type of types(node)) {
      const missing = missingFields(node, type);
      if (missing.length) found.push(`${type} is missing ${missing.join(", ")}`);
    }
    for (const child of Object.values(node)) visit(child, depth + 1);
  };
  for (const block of blocks.slice(0, 30)) { try { visit(JSON.parse(block), 0); } catch { /* invalid JSON is reported separately */ } }
  return found;
}
