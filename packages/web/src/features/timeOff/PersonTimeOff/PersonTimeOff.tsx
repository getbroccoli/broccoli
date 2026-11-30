import { useQuery } from "@apollo/client/react";

import { PersonTimeOffDocument } from "@/__generated__/graphql";

import { TimeOffSection } from "./TimeOffSection";

type Props = { employee: { id: string; firstName: string } };

/** Time off's part of a person's overview: their allowances and requests, read on their own. */
export function PersonTimeOff({ employee }: Props) {
  const { data } = useQuery(PersonTimeOffDocument, { variables: { id: employee.id } });
  const timeOff = data?.employee;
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
