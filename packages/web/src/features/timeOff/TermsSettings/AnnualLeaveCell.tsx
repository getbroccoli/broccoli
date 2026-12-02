import { useQuery } from "@apollo/client/react";

import { TermsTimeOffListDocument } from "@/__generated__/graphql";
import { annualLeaveSummary, companyToday, splitVersions } from "@/features/termsDisplay";

/** A set of terms' Annual leave today, in the terms list. */
export function AnnualLeaveCell({ termsId }: { termsId: string }) {
  const terms = useQuery(TermsTimeOffListDocument).data?.allTerms.find(({ id }) => id === termsId);
  const annualLeave = terms?.timeOff.find(
    ({ timeOffType }) => timeOffType.typeKey === "ANNUAL_LEAVE",
  );
  return annualLeaveSummary(splitVersions(annualLeave?.versions ?? [], companyToday()).current);
}
