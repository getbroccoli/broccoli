import type { RuleSource } from "../graphql";
import { addDays } from "../format";

import { splitVersions } from "./termsText";

/**
 * The start dates of planned changes the person's own week or rules make, which Cancel change can
 * remove: a planned own version, and a planned return after one, also to nothing where the terms
 * offer no rules. A change the terms plan is theirs.
 */
export function cancellableStarts(
  versions: readonly { source: RuleSource; startDate: string; endDate?: string | null }[],
  today: string,
): string[] {
  const { current, planned } = splitVersions(versions, today);
  const shown = current ? [current, ...planned] : planned;
  return shown.flatMap((version, index) => {
    const before = shown[index - 1];
    const next = shown[index + 1];
    const followsOwn = before?.source === "THEIR_OWN" && endsDayBefore(before, version.startDate);
    const starts =
      version !== current && (version.source === "THEIR_OWN" || followsOwn)
        ? [version.startDate]
        : [];
    const returnsToNothing =
      version.source === "THEIR_OWN" &&
      version.endDate != null &&
      !(next && endsDayBefore(version, next.startDate));
    return returnsToNothing ? [...starts, addDays(version.endDate!, 1)] : starts;
  });
}

/** The week or rules a row's actions start from: today's, or the first for a person not started yet. */
export function versionToEditFrom<Version extends { startDate: string; endDate?: string | null }>(
  versions: readonly Version[],
  today: string,
): Version | null {
  const { current, planned } = splitVersions(versions, today);
  return current ?? planned[0] ?? null;
}

function endsDayBefore(version: { endDate?: string | null }, date: string): boolean {
  return version.endDate != null && addDays(version.endDate, 1) === date;
}
