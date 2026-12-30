import { useQuery } from "@getbroccoli/web-sdk/data";
import type { PersonTabPerson } from "@getbroccoli/web-sdk/people";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { PersonTimeOffDocument } from "../__generated__/graphql";

import { t } from "../i18n";
import { TimeOffSection } from "./TimeOffSection";

type Props = { employee: PersonTabPerson };

/** Time off's tab in a person's panel: their allowances and requests, read on their own. */
export function PersonTimeOff({ employee }: Props) {
  const { data, error, refetch } = useQuery(PersonTimeOffDocument, {
    variables: { id: employee.id },
  });
  const timeOff = data?.employee;
  if (error && !timeOff) {
    // In place: the panel may hold unsaved edits.
    return (
      <p role="alert" className="flex items-center gap-2 text-sm text-muted-foreground">
        {t("people.panel.timeOff.loadFailed")}
        <Button variant="ghost" size="sm" onClick={() => void refetch()}>
          {t("people.panel.timeOff.history.retry")}
        </Button>
      </p>
    );
  }
  if (!data) return <Skeleton className="h-40 shrink-0 rounded-xl" />;
  // A person the viewer may not see the time off of has none.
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
