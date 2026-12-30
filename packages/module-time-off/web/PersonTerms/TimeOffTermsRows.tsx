import { useQuery } from "@getbroccoli/web-sdk/data";
import {
  changeLineOn,
  type EmploymentTermsRowsProps,
  ruleSourceLabel,
} from "@getbroccoli/web-sdk/terms";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { PersonTermsTimeOffDocument } from "../__generated__/graphql";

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
  // Terms published in Settings in this tab send it no nudge, so it reads again each time the panel opens.
  const { data, error, refetch } = useQuery(PersonTermsTimeOffDocument, {
    variables: { id: employeeId },
    fetchPolicy: "cache-and-network",
  });
  const { preview } = useMovePreview(move);
  const timeOff = data?.employee?.employmentTerms?.timeOff;
  if (error && !timeOff) {
    // The working week above stays; only time off's rows could not be read.
    return (
      <li
        role="alert"
        className="flex items-center gap-2 border-b border-border/60 px-3 py-2.5 text-sm text-muted-foreground last:border-b-0"
      >
        {t("people.panel.timeOff.loadFailed")}
        <Button variant="ghost" size="sm" onClick={() => void refetch()}>
          {t("people.panel.timeOff.history.retry")}
        </Button>
      </li>
    );
  }
  if (!data) {
    return Array.from({ length: 4 }, (_, row) => (
      <li key={row} className="border-b border-border/60 px-3 py-2.5 last:border-b-0">
        <Skeleton className="h-8 max-sm:h-23" />
      </li>
    ));
  }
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
