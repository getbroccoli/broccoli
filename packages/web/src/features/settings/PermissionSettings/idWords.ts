/** The module a dotted id names, such as `acme.fleet` of `acme.fleet.job`; null for a core id. */
export function moduleOfId(id: string): string | null {
  const separator = id.lastIndexOf(".");
  return separator === -1 ? null : id.slice(0, separator);
}

/** An id's last segment in sentence case: `acme.fleet.jobSheet` and `job_sheet` read Job sheet. */
export function wordsOfId(id: string): string {
  const words = id
    .slice(id.lastIndexOf(".") + 1)
    .replaceAll("_", " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
