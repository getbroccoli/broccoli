import { useState } from "react";

/** Holds a list's total for its membership while later pages load; null means the port has no count. */
export function useRecordListTotal(membership: string, asked: number | null | undefined) {
  const [held, setHeld] = useState<{ membership: string; total: number | null }>();
  if (asked !== undefined && (held?.membership !== membership || held.total !== asked)) {
    setHeld({ membership, total: asked });
  }
  return asked !== undefined ? asked : held?.membership === membership ? held.total : undefined;
}
