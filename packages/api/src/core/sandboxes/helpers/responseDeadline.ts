import type { ServerResponse } from "node:http";

/** Read-only review work stops with the reply, the run or its shared deadline. */
export function responseDeadline(
  response: ServerResponse,
  timeoutMs: number,
  serving?: AbortSignal,
): AbortSignal {
  const disconnected = new AbortController();
  if (response.destroyed) disconnected.abort();
  response.once("close", () => disconnected.abort());
  return AbortSignal.any([
    disconnected.signal,
    AbortSignal.timeout(timeoutMs),
    ...(serving ? [serving] : []),
  ]);
}
