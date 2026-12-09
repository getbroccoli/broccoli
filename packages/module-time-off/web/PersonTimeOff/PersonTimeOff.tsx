import { useQuery } from "@getbroccoli/web-sdk/data";
import { Button } from "@getbroccoli/web-sdk/ui";

import { PersonTimeOffDocument } from "../__generated__/graphql";

import { t } from "../i18n";
import { TimeOffSection } from "./TimeOffSection";

type Props = { employee: { id: string; firstName: string } };

/** Time off's part of a person's overview: their allowances and requests, read on their own. */
export function PersonTimeOff({ employee }: Props) {
  // Read again each time the overview opens, as the whole panel was, so a decision made elsewhere shows.
  const { data, error, refetch } = useQuery(PersonTimeOffDocument, {
    variables: { id: employee.id },
    fetchPolicy: "cache-and-network",
  });
  const timeOff = data?.employee;
  if (error && !timeOff) {
    // In place: the overview may hold unsaved edits.
    return (
      <p role="alert" className="flex items-center gap-2 text-sm text-muted-foreground">
        {t("people.panel.timeOff.loadFailed")}
        <Button variant="ghost" size="sm" onClick={() => void refetch()}>
          {t("people.panel.timeOff.history.retry")}
        </Button>
      </p>
    );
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
