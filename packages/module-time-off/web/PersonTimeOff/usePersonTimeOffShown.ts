import { useQuery } from "@getbroccoli/web-sdk/data";
import type { PersonTabPerson } from "@getbroccoli/web-sdk/people";

import { PersonTimeOffTabDocument } from "../__generated__/graphql";

/**
 * Whether the panel shows the person's time off tab: a viewer who may see none of it sees no tab,
 * and a read that failed keeps it so its retry stays reachable. Undefined until the first answer.
 */
export function usePersonTimeOffShown({ id }: PersonTabPerson): boolean | undefined {
  const { data, previousData, error } = useQuery(PersonTimeOffTabDocument, {
    variables: { id },
  });
  if (error) return true;
  const read = data ?? previousData;
  return read && read.employee?.timeOffTypes != null;
}
