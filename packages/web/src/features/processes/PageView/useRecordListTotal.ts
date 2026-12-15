import { useReactiveVar } from "@apollo/client/react";
import { useState } from "react";

import { recordListTotalsReset } from "@/apollo";

import { asksTotalOf, type HeldRecordListTotal, totalRequestKeyOf } from "./recordListTotal";

/** Whether the rows query asks for the total, keeps it for its membership, and hides it on access reset. */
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
  const reset = useReactiveVar(recordListTotalsReset);
  const [seenReset, setSeenReset] = useState(reset);
  const [held, setHeld] = useState<HeldRecordListTotal>();
  const [request, setRequest] = useState<{ key: string; ask: boolean }>();
  const [lastData, setLastData] = useState<unknown>(undefined);
  const [ignoredData, setIgnoredData] = useState<unknown>(undefined);
  const resetPending = seenReset !== reset;
  if (resetPending) {
    setSeenReset(reset);
    setHeld(undefined);
    setIgnoredData(lastData);
  }
  const key = totalRequestKeyOf(`${queryKey}#${reset}`, after, revision);
  const ask =
    resetPending || request?.key !== key
      ? resetPending || asksTotalOf(held, membership, revision)
      : request.ask;
  if (request?.key !== key) setRequest({ key, ask });
  const observe = (data: unknown, asked: number | null | undefined) => {
    if (data !== lastData) setLastData(data);
    if (resetPending) return;
    if (ignoredData !== undefined && data === ignoredData) return;
    if (ignoredData !== undefined) setIgnoredData(undefined);
    if (
      asked !== undefined &&
      (held?.membership !== membership || held.revision !== revision || held.total !== asked)
    ) {
      setHeld({ membership, revision, total: asked });
    }
  };
  return {
    ask,
    total: resetPending ? undefined : held?.membership === membership ? held.total : undefined,
    observe,
    reset,
    resetPending,
  };
}
