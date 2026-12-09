import { useQuery } from "@getbroccoli/web-sdk/data";

import { PersonTermsTimeOffDocument } from "../__generated__/graphql";

import { t } from "../i18n";

/** When the person's leave year starts, under their terms' rows; nothing for types without a balance. */
export function LeaveYearNote({ employeeId }: { employeeId: string }) {
  const { data } = useQuery(PersonTermsTimeOffDocument, { variables: { id: employeeId } });
  // A type without a balance has no leave year; the first one with one says it.
  const leaveYear = data?.employee?.employmentTerms?.timeOff
    ?.flatMap(({ versions }) => versions)
    .find(({ rules }) => rules?.leaveYearStart)?.rules?.leaveYearStart;
  if (!leaveYear) return null;
  return (
    <p className="border-t border-border/60 px-3 py-2 text-[13px] text-muted-foreground">
      {leaveYear.kind === "LEAVE_YEAR_FROM_EMPLOYEE_START_DATE"
        ? t("people.panel.terms.leaveYearFromStart")
        : t("people.panel.terms.leaveYear", {
            date: DAY_AND_MONTH.format(
              Date.UTC(2000, (leaveYear.month ?? 1) - 1, leaveYear.day ?? 1),
            ),
          })}
    </p>
  );
}

// Formatted in UTC from a UTC timestamp, so no time zone moves the calendar day.
const DAY_AND_MONTH = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
