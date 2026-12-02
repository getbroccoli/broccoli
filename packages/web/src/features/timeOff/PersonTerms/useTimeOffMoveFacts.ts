import { useQuery } from "@apollo/client/react";

import { BulkTermsChangeTimeOffPreviewDocument } from "@/__generated__/graphql";
import { versionOn } from "@/features/termsDisplay";

import { useMovePreview } from "./useMovePreview";
import { type MoveFacts, type TermsMove } from "@/features/employees";
import { t } from "../i18n";

/**
 * What a move does to time off from its date: for one person, the types they keep their own rules
 * for, by name, and whether any type is offered to them then; for several, who keeps rules of
 * their own, read without the rest of their rules.
 */
export function useTimeOffMoveFacts(move: TermsMove | null): MoveFacts {
  const one = move !== null && move.employeeIds.length === 1;
  const single = useMovePreview(one ? move : null);
  const bulk = useQuery(BulkTermsChangeTimeOffPreviewDocument, {
    variables: { input: move ?? { employeeIds: [], termsId: null, startDate: "" } },
    // Read afresh each time: a save since may have moved some of them.
    fetchPolicy: "network-only",
    skip: !move || one,
  });
  const moves = one ? single.moves : (move && bulk.data?.termsChangePreview.moves) || [];
  const after = single.preview?.employmentTerms?.timeOff ?? [];
  const date = move?.startDate ?? "";
  return {
    // Each from their own move date: someone who starts later moves from their start.
    peopleWithOwnSettings: moves
      .filter(({ startDate, employmentTerms }) =>
        (employmentTerms?.timeOff ?? []).some(
          ({ versions }) => versionOn(versions, startDate)?.source === "THEIR_OWN",
        ),
      )
      .map(({ employee }) => employee.id),
    ownSettings: after.flatMap(({ timeOffType, versions }) => {
      const version = versionOn(versions, date);
      return version?.source === "THEIR_OWN" && version.rules ? [timeOffType.name] : [];
    }),
    noWeekNote: after.some(({ versions }) => Boolean(versionOn(versions, date)?.rules))
      ? t("changeTerms.noWorkingWeek")
      : null,
    pending: one ? single.loading : Boolean(move) && bulk.loading,
    failed: one ? single.failed : Boolean(move) && Boolean(bulk.error),
  };
}
