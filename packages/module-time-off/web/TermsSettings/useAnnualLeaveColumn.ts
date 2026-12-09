import { useQuery } from "@getbroccoli/web-sdk/data";
import { companyToday, splitVersions } from "@getbroccoli/web-sdk/terms";

import { TermsTimeOffListDocument } from "../__generated__/graphql";

import { annualLeaveSummary } from "../Rules/rulesText";

/** Each set of terms' Annual leave today, by terms id, for the terms list; null until read. */
export function useAnnualLeaveColumn(): ReadonlyMap<string, string> | null {
  // Uncached: the list's own read owns the cached set of terms, and each visit reads it afresh.
  const { data } = useQuery(TermsTimeOffListDocument, { fetchPolicy: "no-cache" });
  if (!data) return null;
  const today = companyToday();
  return new Map(
    data.allTerms.map(({ id, timeOff }) => {
      const annualLeave = timeOff.find(({ timeOffType }) => timeOffType.typeKey === "ANNUAL_LEAVE");
      return [id, annualLeaveSummary(splitVersions(annualLeave?.versions ?? [], today).current)];
    }),
  );
}
