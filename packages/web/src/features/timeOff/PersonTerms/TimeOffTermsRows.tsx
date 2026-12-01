import { useQuery } from "@apollo/client/react";

import { PersonTermsTimeOffDocument } from "@/__generated__/graphql";
import { changeLineOn, ruleSourceLabel } from "@/features/employees";
import type { EmploymentTermsRowsProps } from "@/lib/modules";

import { t } from "../i18n";
import { describeRules } from "./ownRulesText";
import { TimeOffTypeRow } from "./TimeOffTypeRow";
import { useMovePreview } from "./useMovePreview";
import type { OwnRulesEdit } from "./useOwnRulesEdit";

/** A row per company time off type on a person's Employment terms tab, with what a move changes. */
export function TimeOffTermsRows({
  employeeId,
  firstName,
  viewerIsPerson,
  edit,
  locked,
  earliest,
  termsOn,
  currentTermsName,
  move,
}: EmploymentTermsRowsProps) {
  // Read each time the tab shows, as the tab reads the rest: Settings may have planned changes.
  const { data } = useQuery(PersonTermsTimeOffDocument, {
    variables: { id: employeeId },
    fetchPolicy: "cache-and-network",
  });
  const preview = useMovePreview(move);
  const timeOff = data?.employee?.employmentTerms?.timeOff;
  if (!timeOff) return null;
  const sourceOf = (version: { source: "FROM_THEIR_TERMS" | "THEIR_OWN"; startDate: string }) =>
    ruleSourceLabel(version.source, {
      termsName: termsOn(version.startDate)?.termsName ?? "",
      viewerIsPerson,
      personFirstName: firstName,
    });
  const notOffered = t("people.panel.terms.notOfferedLower");
  return timeOff.map((type) => {
    const sameType = (other: { timeOffType: { id: string } }) =>
      other.timeOffType.id === type.timeOffType.id;
    const before = preview?.currentTerms?.timeOff?.find(sameType);
    const after = preview?.employmentTerms?.timeOff?.find(sameType);
    return (
      <TimeOffTypeRow
        key={type.timeOffType.id}
        employeeId={employeeId}
        firstName={firstName}
        timeOff={type}
        sourceOf={sourceOf}
        currentTermsName={currentTermsName}
        change={
          move &&
          preview &&
          changeLineOn(
            before?.versions ?? [],
            after?.versions ?? [],
            move.startDate,
            (version) => describeRules(version, notOffered),
            notOffered,
          )
        }
        // The edit this module's `useEdit` made, handed back by the tab.
        edit={edit as OwnRulesEdit | null}
        locked={locked}
        earliest={earliest}
        termsOn={termsOn}
      />
    );
  });
}
