import { versionOn } from "@/features/termsDisplay";
import type { MoveFacts, TermsMove } from "@/lib/modules";

import { useMovePreview } from "./useMovePreview";

/**
 * What a move does to time off from its date: for a one-person save line, the types the person keeps
 * their own rules for, by name, and whether any type is offered to them then; and everyone moved who
 * keeps rules of their own.
 */
export function useTimeOffMoveFacts(move: TermsMove | null): MoveFacts {
  const { preview, moves, loading, failed } = useMovePreview(move);
  const after = preview?.employmentTerms?.timeOff ?? [];
  const date = move?.startDate ?? "";
  return {
    // Each from their own move date: someone who starts later moves from their start.
    peopleKeepingOwn: moves
      .filter(({ startDate, employmentTerms }) =>
        (employmentTerms?.timeOff ?? []).some(
          ({ versions }) => versionOn(versions, startDate)?.source === "THEIR_OWN",
        ),
      )
      .map(({ employee }) => employee.id),
    keepsOwn: after.flatMap(({ timeOffType, versions }) => {
      const version = versionOn(versions, date);
      return version?.source === "THEIR_OWN" && version.rules ? [timeOffType.name] : [];
    }),
    applies: after.some(({ versions }) => Boolean(versionOn(versions, date)?.rules)),
    pending: loading,
    failed,
  };
}
