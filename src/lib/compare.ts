/**
 * Locale-independent text ordering. `String.prototype.localeCompare` and `toLocaleLowerCase` follow the machine's
 * locale, so the same data can sort differently on a laptop, in CI and in production (for example "ä" sorts next to
 * "a" in en-US but after "z" in sv-SE). Anything that is stored, tested or served must use this instead.
 */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
