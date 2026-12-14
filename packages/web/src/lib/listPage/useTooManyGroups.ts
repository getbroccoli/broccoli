import { useEffect, useState } from "react";

import { applicationErrorOf } from "@/apollo";

/**
 * The fields the API refused to group by for holding more than 50 values. The list drops such a
 * grouping, and its Group menu shows the field as unavailable.
 * shortcut: a field stays refused until the list unmounts, even after a filter narrows it.
 */
export function useTooManyGroups(error: unknown, field: string | undefined, clear: () => void) {
  const [tooMany, setTooMany] = useState<ReadonlySet<string>>(new Set());
  const refused =
    applicationErrorOf(error)?.fieldErrors.some(({ code }) => code === "too_many_groups") ?? false;
  // Remembered while rendering, as the refusal goes away with the grouping it refused.
  if (refused && field && !tooMany.has(field)) setTooMany(new Set([...tooMany, field]));
  useEffect(() => {
    if (refused) clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new refusal drops the grouping
  }, [refused]);
  return tooMany;
}
