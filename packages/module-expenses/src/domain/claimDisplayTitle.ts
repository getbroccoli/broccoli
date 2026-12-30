import { dateInLondon, formatDay } from "@getbroccoli/sdk/dates";

/** The claim's title, or the screen's "Claim of {day}" when it has none. */
export function claimDisplayTitle(title: string | null, submittedAt: Date): string {
  const named = title?.trim();
  if (named) return named;
  return `Claim of ${formatDay(dateInLondon(submittedAt))}`;
}
