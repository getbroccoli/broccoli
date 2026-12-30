/** The module a dotted id names, such as `acme.fleet` of `acme.fleet.job`; null for a core id. */
export function moduleOfId(id: string): string | null {
  const separator = id.lastIndexOf(".");
  return separator === -1 ? null : id.slice(0, separator);
}
