/** The labels as a file's headers: a label an earlier one has gets a number, as in "Manager (2)". */
export function uniqueHeaders(labels: readonly string[]): string[] {
  const headers = new Set<string>();
  for (const label of labels) {
    let header = label;
    for (let count = 2; headers.has(header); count += 1) header = `${label} (${count})`;
    headers.add(header);
  }
  return [...headers];
}
