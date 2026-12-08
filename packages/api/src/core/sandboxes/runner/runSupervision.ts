import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@getbroccoli/sdk";

import type { ClaimedRun } from "../app";
import type { ReportedMigrations } from "../domain";
import type { ControlRequest } from "../http";
import { type ChildExit, isChildReady } from "./childLauncher";

/** A heartbeat well inside live’s runner contact window. */
export const HEARTBEAT_INTERVAL_MS = 5_000;
/** The interval before reporting an answering child ready. */
const READY_POLL_MS = 500;

type RunEnd = "revoked" | "exited" | "halted";

export type Send = (request: ControlRequest) => Promise<{ status: number; body: unknown } | null>;

interface ChildSupervision {
  run: ClaimedRun;
  releaseIdentity?: string;
  serving: { ready: boolean };
  /** Lets browsers in; live's slot port keeps them out until it has the run as ready. */
  openIngress: () => void;
  /** What the child wrote of its release step, sent with the ready report. */
  releaseStep: () => Promise<ReportedMigrations>;
  /** Why the run ended, once it has. */
  endOf: () => RunEnd | undefined;
  /** Aborted when the run ends, which wakes the loop. */
  ended: AbortSignal;
  send: Send;
  childPort: number;
  logger: Logger;
}

/**
 * Reports the child ready once it answers, and sends the heartbeat, until the run is revoked, the
 * child exits or the runner halts.
 */
export async function superviseChild({
  run,
  releaseIdentity,
  serving,
  openIngress,
  releaseStep,
  endOf,
  ended,
  send,
  childPort,
  logger,
}: ChildSupervision): Promise<RunEnd> {
  const { credential, id: runId } = run;
  let lastHeartbeat = Date.now();
  for (;;) {
    if (!serving.ready && (await isChildReady(childPort))) {
      const report = await releaseStep();
      const endedBeforeReport = endOf();
      if (endedBeforeReport) return endedBeforeReport;
      // Before reporting, so a browser live admits on READY never meets a closed ingress.
      openIngress();
      const response = await send({
        method: "POST",
        path: "/v1/run/state",
        credential,
        signal: ended,
        body: { state: "READY", ...report, releaseIdentity },
      });
      if (response?.status === 401) return "revoked";
      const endedBeforeIngress = endOf();
      if (endedBeforeIngress) return endedBeforeIngress;
      if (response?.status === 200) {
        serving.ready = true;
        logger.info({ runId }, "Sandbox child ready");
      }
    }
    if (Date.now() - lastHeartbeat >= HEARTBEAT_INTERVAL_MS) {
      lastHeartbeat = Date.now();
      if (
        (await send({ method: "GET", path: "/v1/run", credential, signal: ended }))?.status === 401
      ) {
        return "revoked";
      }
    }
    const nextBeat = Math.max(0, lastHeartbeat + HEARTBEAT_INTERVAL_MS - Date.now());
    await sleep(serving.ready ? nextBeat : Math.min(READY_POLL_MS, nextBeat), ended);
    const end = endOf();
    if (end) return end;
  }
}

/** How the run ends, its child's exit, the runner's halt or a revoke; `signal` aborts when it does. */
export function watchRunEnd(
  exited: Promise<ChildExit>,
  halted: Promise<"halted">,
  revoked: AbortSignal,
): { end?: RunEnd; exit?: ChildExit; signal: AbortSignal } {
  const ended = new AbortController();
  const watched: { end?: RunEnd; exit?: ChildExit; signal: AbortSignal } = {
    signal: ended.signal,
  };
  void Promise.race([
    exited.then((exit) => {
      watched.exit = exit;
      return "exited" as const;
    }),
    halted,
    new Promise<"revoked">((resolve) =>
      revoked.addEventListener("abort", () => resolve("revoked"), { once: true }),
    ),
  ]).then((end) => {
    watched.end = end;
    ended.abort();
  });
  return watched;
}

/** Waits `ms`, or less once `signal` aborts; an abortable timer leaves nothing behind. */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return delay(ms, undefined, { ref: false, signal }).catch(() => {});
}
