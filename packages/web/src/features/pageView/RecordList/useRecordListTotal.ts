import { useReactiveVar } from "@apollo/client/react";
import { useState } from "react";

import { recordListTotalsReset, recordListTotalsSettled } from "@/apollo";

import {
  asksTotalOf,
  type HeldRecordListTotal,
  resetPendingOf,
  totalRequestKeyOf,
} from "./recordListTotal";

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
  const settled = useReactiveVar(recordListTotalsSettled);
  const [seenReset, setSeenReset] = useState(reset);
  const [held, setHeld] = useState<HeldRecordListTotal>();
  const [request, setRequest] = useState<{ key: string; ask: boolean }>();
  const [lastData, setLastData] = useState<unknown>(undefined);
  const [ignoredData, setIgnoredData] = useState<unknown>(undefined);
  const resetPending = resetPendingOf(reset, settled);
  if (seenReset !== reset) {
    setSeenReset(reset);
    setHeld(undefined);
    setIgnoredData(lastData);
  }
  const key = totalRequestKeyOf(`${queryKey}#${reset}`, after, revision);
  const ask = askForTotal({ resetPending, request, key, held, membership, revision });
  if (!resetPending && request?.key !== key) setRequest({ key, ask });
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

/** Whether a list asks for its total now, keeping its request unchanged while an access reset is pending. */
function askForTotal({
  resetPending,
  request,
  key,
  held,
  membership,
  revision,
}: {
  resetPending: boolean;
  request: { key: string; ask: boolean } | undefined;
  key: string;
  held: HeldRecordListTotal | undefined;
  membership: string;
  revision: number;
}): boolean {
  if (resetPending) return request?.ask ?? false;
  if (request?.key === key) return request.ask;
  return asksTotalOf(held, membership, revision);
}
