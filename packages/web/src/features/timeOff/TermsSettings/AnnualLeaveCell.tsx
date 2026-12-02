import { useQuery } from "@apollo/client/react";

import { TermsTimeOffListDocument } from "@/__generated__/graphql";
import { annualLeaveSummary, companyToday, splitVersions } from "@/features/termsDisplay";

/** A set of terms' Annual leave today, in the terms list. */
export function AnnualLeaveCell({ termsId }: { termsId: string }) {
  const { data } = useQuery(TermsTimeOffListDocument);
  // Nothing until read, rather than "Not offered" for rules that are only loading.
  if (!data) return null;
  const terms = data.allTerms.find(({ id }) => id === termsId);
  const annualLeave = terms?.timeOff.find(
    ({ timeOffType }) => timeOffType.typeKey === "ANNUAL_LEAVE",
  );
  return annualLeaveSummary(splitVersions(annualLeave?.versions ?? [], companyToday()).current);
}
