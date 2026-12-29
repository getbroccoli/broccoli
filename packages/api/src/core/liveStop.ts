import type { ServerResponse } from "node:http";
import type { Logger } from "@getbroccoli/sdk";

/** A newly committed release, which live stops for so the supervisor applies it. */
export type ReleaseStopRequest = { buildId: string; releaseId: string };

/** A release, or a module switch, whose change the next start takes. */
export type StopRequest = ReleaseStopRequest | { moduleId: string };

/** Asks for the stop without the caller waiting for it; a failure is logged. */
export function stopOf(
  requestStop: (request: StopRequest) => void | Promise<void>,
  logger: Logger,
) {
  return (request: StopRequest) => {
    void Promise.resolve()
      .then(() => requestStop(request))
      .catch(() => logger.error(request, "Live could not stop after a request"));
  };
}

/** One request's stop: the first ask stops live once `response` is sent, later ones do nothing. */
export function stopOnceAfter(
  response: ServerResponse,
  stop: (request: StopRequest) => void,
): (request: StopRequest) => void {
  let scheduled = false;
  return (request) => {
    if (scheduled) return;
    scheduled = true;
    afterResponse(response, () => stop(request));
  };
}

function afterResponse(response: ServerResponse, complete: () => void) {
  if (response.writableFinished || response.destroyed) {
    complete();
    return;
  }
  const done = () => {
    response.off("finish", done);
    response.off("close", done);
    complete();
  };
  response.once("finish", done);
  response.once("close", done);
}
