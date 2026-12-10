/** The address value of a tab: its label in lowercase, each run of other characters one dash. */
export function tabSlugOf(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}
