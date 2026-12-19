/** The tag the counter's `next` number gives, at least five digits: 42 is "00042". */
export function numberedTag(next: number): string {
  return String(next).padStart(5, "0");
}
