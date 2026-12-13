import type { Logger } from "@getbroccoli/sdk";

import type { ClaimedRun } from "../app";
import type { ControlSender } from "../http";
import { createBrowserReview } from "./browserReview";
import type { ChildIngress } from "./childIngress";
import type { LogBuffer } from "./logBuffer";
import { readoutRunOf, type RunReadout } from "./runReadout";

interface RunBrowserOptions {
  control: ControlSender;
  readout: RunReadout;
  ingress: ChildIngress;
  childPort: number;
  readoutToken: string;
  logger: Logger;
  importMapHash: string;
  serving: AbortSignal;
  isReady: () => boolean;
  revoke: AbortController;
  logs: LogBuffer;
}

/** Shares a run's private readout and audit with its browser ingress once live reports it ready. */
export function connectRunBrowser(
  run: ClaimedRun,
  {
    control,
    readout,
    ingress,
    childPort,
    readoutToken,
    logger,
    importMapHash,
    serving,
    isReady,
    revoke,
    logs,
  }: RunBrowserOptions,
): { openIngress: () => void } {
  const credential = run.credential;
  const served = readoutRunOf(run, logs, {
    childPort,
    readoutToken,
    // Reads do not touch the status file shared with claim and heartbeat.
    askLive: (signal) =>
      control.send({ method: "GET", path: "/v1/run", credential, signal }).catch(() => null),
    revoke: () => revoke.abort(),
    slot: run.slot,
    runSignal: serving,
    isReady,
  });
  const admission = {
    slot: run.slot,
    sandboxId: run.sandboxId,
    runId: run.id,
    credential,
    candidate: run.packages.length > 0,
    origin: run.origin,
    ownSite: run.ownSite,
    importMapHash,
  };
  readout.serve(served);
  return {
    openIngress: () =>
      ingress.open(
        admission,
        createBrowserReview({
          run: admission,
          control,
          child: { port: childPort, token: readoutToken },
          logs,
          serving,
          logger,
        }),
      ),
  };
}
