import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@getbroccoli/sdk";

import type { ClaimedRun } from "../app";
import { MAX_APP_MENU_WARNINGS, type ReportedMigrations, type SandboxRunFailure } from "../domain";
import type { ControlRequest } from "../http";
import { type ChildExit, isChildReady, type StartedChild } from "./childLauncher";
import { retainEndedLogs } from "./endedRunLogs";
import type { LogBuffer } from "./logBuffer";
import { failureOf, readReleaseStep } from "./releaseStepFile";

/** A heartbeat well inside live’s runner contact window. */
export const HEARTBEAT_INTERVAL_MS = 5_000;
/** The interval before reporting an answering child ready. */
const READY_POLL_MS = 500;

type RunEnd = "revoked" | "exited" | "halted";

export type Send = (request: ControlRequest) => Promise<{ status: number; body: unknown } | null>;

/** Reports the run failed, with what the runner learned of its migrations. */
export function reportRunFailure(
  send: Send,
  run: ClaimedRun,
  failure: SandboxRunFailure,
  migrations: ReportedMigrations = {},
): Promise<{ status: number; body: unknown } | null> {
  return send({
    method: "POST",
    path: "/v1/run/state",
    credential: run.credential,
    body: { state: "FAILED", failure, ...migrations },
  });
}

/** Reads the child's release report and adds each warning once, across ready retries and exit. */
export function releaseStepWithWarnings(runFolder: string, logs: LogBuffer) {
  const noted = new Set<string>();
  return async () => {
    const report = await readReleaseStep(runFolder);
    for (const warning of report.warnings ?? []) {
      if (noted.size === MAX_APP_MENU_WARNINGS) break;
      const key = JSON.stringify([warning.code, warning.moduleId, warning.path]);
      if (noted.has(key)) continue;
      noted.add(key);
      logs.appendMenuWarning(warning);
    }
    return report;
  };
}

interface ChildSupervision {
  run: ClaimedRun;
  releaseIdentity?: string;
  serving: { ready: boolean };
  /** Lets browsers in; live's slot port keeps them out until it has the run as ready. */
  openIngress: () => void;
  /** Reads the child's release report and adds its warnings to the bounded readout. */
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
export async function superviseChild(supervision: ChildSupervision): Promise<RunEnd> {
  const { run, serving, endOf, send, childPort, ended } = supervision;
  const { credential } = run;
  let lastHeartbeat = Date.now();
  for (;;) {
    if (!serving.ready && (await isChildReady(childPort))) {
      const end = await reportReady(supervision);
      if (end) return end;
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

/**
 * Reports the answering child ready, unless the run ended meanwhile; says how it ended, or nothing.
 */
async function reportReady({
  run: { credential, id: runId },
  releaseIdentity,
  serving,
  openIngress,
  releaseStep,
  endOf,
  ended,
  send,
  logger,
}: ChildSupervision): Promise<RunEnd | undefined> {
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

/**
 * Stops serving an ended run, keeps its lines for live, and reports a child that never became
 * ready. A runner abandoning its run keeps nothing.
 */
export async function closeRun(
  run: ClaimedRun,
  {
    end,
    child,
    logs,
    exit,
    ready,
    archiveFolder,
    releaseStep,
    send,
    logger,
    abandoned,
    stopServing,
  }: {
    end: RunEnd;
    child: StartedChild;
    logs: LogBuffer;
    /** The child's exit, once the run ended because of it. */
    exit?: ChildExit;
    ready: boolean;
    archiveFolder: string;
    releaseStep: ChildSupervision["releaseStep"];
    send: Send;
    logger: Logger;
    abandoned: () => boolean;
    /** Stops serving the run: its readout and its browser ingress. */
    stopServing: () => void;
  },
): Promise<void> {
  if (abandoned()) return;
  stopServing();
  const report = end === "exited" && !ready ? await releaseStep() : undefined;
  await retainEndedLogs({
    archiveFolder,
    runId: run.id,
    logs,
    pipes: end === "exited" ? [child.stdout, child.stderr] : [],
    logger,
  });
  if (abandoned() || end !== "exited") return;
  logger.info({ runId: run.id, code: exit?.code, signal: exit?.signal }, "Sandbox child exited");
  if (ready) return;
  await reportRunFailure(send, run, failureOf(exit), report);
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
