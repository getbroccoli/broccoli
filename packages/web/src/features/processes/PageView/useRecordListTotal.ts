import { useState } from "react";

import { asksTotalOf, type HeldRecordListTotal, totalRequestKeyOf } from "./recordListTotal";

/** Whether the rows query asks for the total, and keeps a list's total while its membership stays. */
export function useRecordListTotal({
  membership,
  revision,
  queryKey,
  after,
}: {
  membership: string;
  revision: number;
  queryKey: string;
  after: string | null;
}) {
  const [held, setHeld] = useState<HeldRecordListTotal>();
  const key = totalRequestKeyOf(queryKey, after, revision);
  const [request, setRequest] = useState<{ key: string; ask: boolean }>();
  const ask = request?.key === key ? request.ask : asksTotalOf(held, membership, revision);
  if (request?.key !== key) setRequest({ key, ask });
  const observe = (asked: number | null | undefined) => {
    if (
      asked !== undefined &&
      (held?.membership !== membership || held.revision !== revision || held.total !== asked)
    ) {
      setHeld({ membership, revision, total: asked });
    }
  };
  return { ask, total: held?.membership === membership ? held.total : undefined, observe };
}
