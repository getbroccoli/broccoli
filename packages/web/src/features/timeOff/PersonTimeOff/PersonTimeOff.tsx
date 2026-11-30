import { useQuery } from "@apollo/client/react";

import { PersonTimeOffDocument } from "@/__generated__/graphql";

import { t } from "../i18n";
import { TimeOffSection } from "./TimeOffSection";

type Props = { employee: { id: string; firstName: string } };

/** Time off's part of a person's overview: their allowances and requests, read on their own. */
export function PersonTimeOff({ employee }: Props) {
  // Read again each time the overview opens, as the whole panel was, so a decision made elsewhere shows.
  const { data, error } = useQuery(PersonTimeOffDocument, {
    variables: { id: employee.id },
    fetchPolicy: "cache-and-network",
  });
  const timeOff = data?.employee;
  if (error && !timeOff) {
    return <p className="text-sm text-muted-foreground">{t("people.panel.timeOff.loadFailed")}</p>;
  }
  // Shown once read; a person the viewer may not see the time off of has none.
  if (!timeOff?.timeOffTypes) return null;
  return (
    <TimeOffSection
      person={employee}
      timeOffTypes={timeOff.timeOffTypes}
      permit={timeOff.canCreateTimeOff}
      requests={timeOff.timeOffRequests ?? null}
    />
  );
}
