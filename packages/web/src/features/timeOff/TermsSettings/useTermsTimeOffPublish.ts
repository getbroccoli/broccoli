import { useQuery } from "@apollo/client/react";

import { TermsTimeOffDocument, TermsTimeOffListDocument } from "@/__generated__/graphql";
import { companyToday, versionOn } from "@/features/termsDisplay";

import { rulesChangeBox, stopChangeBox } from "./termsRulesDraft";
import type { TimeOffRow } from "./termsTimeOffQueries";
import { type PublishPart } from "@/features/settings";

/** The terms' unpublished rules and stops, and what publishing them from `startDate` does. */
export function useTermsTimeOffPublish(termsId: string, startDate: string | null): PublishPart {
  const { data, error, refetch } = useQuery(TermsTimeOffDocument, { variables: { id: termsId } });
  const rows = data?.terms?.timeOff;
  const drafts = (rows ?? []).flatMap(({ unpublished }) => (unpublished ? [unpublished] : []));
  return {
    // Until read, even after a failure: Publish without them would leave their drafts out.
    pending: !rows,
    failed: !rows && error !== undefined,
    retry: () => void refetch(),
    drafts: drafts.map(({ id, revision }) => ({ id, revision })),
    allowedStarts: changesCounts(rows ?? []) ? "LEAVE_YEAR_START" : "ANY_DAY",
    removalDraftIds: drafts.filter(({ stops }) => stops).map(({ id }) => id),
    changes: startDate ? (rows ?? []).flatMap((row) => changeOf(row, startDate)) : [],
    refetchAfterPublish: [TermsTimeOffDocument, TermsTimeOffListDocument],
  };
}

/** Whether an unpublished type's rules count it differently from today's, so they start a leave year. */
function changesCounts(rows: readonly TimeOffRow[]): boolean {
  // Against the rules from this leave year's start to today, which stay before any date picked; a
  // planned row Publish may replace is checked by the server against the date actually picked.
  const today = companyToday();
  return rows.some(
    ({ unpublished, versions }) =>
      unpublished !== null &&
      !unpublished.stops &&
      versions.some(
        ({ startDate, balance }) => startDate <= today && balance !== unpublished.balance,
      ),
  );
}

/** What publishing a type's unpublished rules or stop from `startDate` changes; none without one. */
function changeOf({ timeOffType, unpublished, versions }: TimeOffRow, startDate: string) {
  if (!unpublished) return [];
  const box = unpublished.stops
    ? stopChangeBox(timeOffType.name, startDate)
    : rulesChangeBox(timeOffType.name, unpublished, versionOn(versions, startDate), startDate);
  const replacesPlanned = versions
    .filter((version) => version.startDate > startDate)
    .map((version) => version.startDate);
  return [{ ...box, replacesPlanned }];
}
