import { randomBytes } from "node:crypto";
import { join } from "node:path";

import type { ClaimedRun } from "../app";
import type { ReportedMigrations } from "../domain";
import type { ControlTransport } from "../http";
import { type ChildExit, childEnvironment, type StartedChild } from "./childLauncher";
import { retainEndedLogs } from "./endedRunLogs";
import { bufferChildOutput, createLogBuffer, type LogBuffer } from "./logBuffer";
import { readReleaseStep } from "./releaseStepFile";
import { fetchRunPackages } from "./runPackages";
import { type Send, reportRunFailure, sleep } from "./runSupervision";
import type { SlotRunnerOptions } from "./slotRunner";
import { createRunFolder } from "./slotFiles";

/** A package check's child never connects: module creation queries nothing. */
const CHECK_DATABASE_URL = "postgres://package-check@127.0.0.1:1/package-check";
/** A package check only loads module definitions; one stuck longer ends with the container. */
const PACKAGE_CHECK_DEADLINE_MS = 60_000;

/**
 * Reports a package check's outcome at once. Only a refused package fails the run: a check that
 * ends otherwise, or not by its deadline, reports nothing, as the full start checks again. Its
 * folder and any child still running end with the container once the runner retires.
 */
export async function runPackageCheck(
  run: ClaimedRun,
  options: SlotRunnerOptions,
  dependencies: {
    control: Pick<ControlTransport, "fetchBytes">;
    runsFolder: string;
    signal: AbortSignal;
    /** Resolves when the runner halts, which ends the wait. */
    halted: Promise<"halted">;
    send: Send;
    /** Where the check's lines are kept for live. */
    archiveFolder: string;
    abandoned: () => boolean;
    logger: SlotRunnerOptions["logger"];
  },
): Promise<void> {
  const { runsFolder, signal, abandoned, archiveFolder, logger } = dependencies;
  const logs = createLogBuffer();
  const checked = await checkedChild(run, options, { ...dependencies, logs });
  if (!abandoned()) {
    await retainEndedLogs({
      archiveFolder,
      runId: run.id,
      logs,
      pipes: checked ? [checked.child.stdout, checked.child.stderr] : [],
      packageCheck: true,
      logger,
    });
  }
  if (signal.aborted) return;
  const releaseStep = checked && (await readReleaseStep(join(runsFolder, run.id)));
  await reportCheckOutcome(run, checked, releaseStep, dependencies);
}

/**
 * Starts a child that only runs the start checks on the run's packages, with no database and
 * throwaway secrets, and returns it as it runs: a refusal is in the run folder's release step.
 */
async function startPackageCheck(
  run: ClaimedRun,
  options: SlotRunnerOptions,
  {
    control,
    runsFolder,
    signal,
    logs,
  }: {
    control: Pick<ControlTransport, "fetchBytes">;
    runsFolder: string;
    signal: AbortSignal;
    logs: LogBuffer;
  },
): Promise<StartedChild> {
  const packages = await fetchRunPackages(control, run, options.logger, signal);
  const folder = await createRunFolder(runsFolder, run.id, {
    sandboxKey: randomBytes(32).toString("base64url"),
    packages,
  });
  await options.launcher.handOver(folder);
  signal.throwIfAborted();
  const env = childEnvironment(run, {
    slot: options.slot,
    databaseUrl: CHECK_DATABASE_URL,
    folder,
    childPort: options.childPort,
    readoutToken: randomBytes(32).toString("base64url"),
    extra: { ...options.childCommandEnv, SANDBOX_CHECK_PACKAGES: "1" },
  });
  const child = options.launcher.start(env, folder);
  bufferChildOutput(logs, child);
  return child;
}

/** The check's child and how it exited, or null when the check did not finish by its deadline. */
async function checkedChild(
  run: ClaimedRun,
  options: SlotRunnerOptions,
  {
    control,
    runsFolder,
    signal,
    halted,
    logs,
  }: {
    control: Pick<ControlTransport, "fetchBytes">;
    runsFolder: string;
    signal: AbortSignal;
    halted: Promise<"halted">;
    logs: LogBuffer;
  },
): Promise<{ child: StartedChild; exit: ChildExit } | null> {
  return Promise.race([
    startPackageCheck(run, options, { control, runsFolder, signal, logs }).then(async (child) => ({
      child,
      exit: await child.exited,
    })),
    halted,
    sleep(PACKAGE_CHECK_DEADLINE_MS, signal).then(() => null),
  ])
    .then((ending) => (ending === "halted" ? null : ending))
    .catch(() => null);
}

/** Reports what the check said: only a refused package fails the run. */
async function reportCheckOutcome(
  run: ClaimedRun,
  checked: { child: StartedChild; exit: ChildExit } | null,
  releaseStep: ReportedMigrations | null,
  {
    signal,
    send,
    logger,
  }: { signal: AbortSignal; send: Send; logger: SlotRunnerOptions["logger"] },
): Promise<void> {
  if (signal.aborted) return;
  if (checked?.exit.code === 0) {
    await send({
      method: "POST",
      path: "/v1/run/state",
      credential: run.credential,
      body: { state: "PACKAGES_CHECKED" },
    });
  } else if (releaseStep?.refusedPackage) {
    const { moduleId } = releaseStep.refusedPackage;
    logger.warn(
      { runId: run.id, moduleId, outcome: "PACKAGE_REFUSED" },
      "Sandbox package check refused a package",
    );
    await reportRunFailure(send, run, "START_FAILED", releaseStep);
  } else {
    logger.warn(
      { runId: run.id, code: checked?.exit.code ?? null, signal: checked?.exit.signal ?? null },
      "Sandbox package check did not finish",
    );
  }
}
