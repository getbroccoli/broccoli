/** The tag the counter's `next` number gives, at least five digits: 42 is "00042". */
export function numberedTag(next: number): string {
  return String(next).padStart(5, "0");
}

/**
 * A tag typed in a spreadsheet. Up to four digits are padded, because a sheet drops leading
 * zeros ("42" is "00042"); a longer number or any other tag stays as written.
 */
export function importedTag(tag: string): string {
  return /^\d{1,4}$/.test(tag) ? numberedTag(Number(tag)) : tag;
}
