import { useQuery } from "@getbroccoli/web-sdk/data";
import type { PersonTabPerson } from "@getbroccoli/web-sdk/people";

import { PersonTimeOffTabDocument } from "../__generated__/graphql";

/**
 * Whether the panel shows the person's time off tab: a viewer who may see none of it sees no tab,
 * and a read that failed keeps it so its retry stays reachable.
 */
export function usePersonTimeOffShown({ id }: PersonTabPerson): boolean {
  const { data, previousData, error } = useQuery(PersonTimeOffTabDocument, {
    variables: { id },
  });
  const timeOff = data?.employee ?? previousData?.employee;
  return error !== undefined || timeOff?.timeOffTypes != null;
}
