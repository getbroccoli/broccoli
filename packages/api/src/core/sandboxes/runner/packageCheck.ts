import { randomBytes } from "node:crypto";

import type { ClaimedRun } from "../app";
import type { ControlTransport } from "../http";
import { type ChildExit, childEnvironment } from "./childLauncher";
import { fetchRunPackages } from "./runPackages";
import type { SlotRunnerOptions } from "./slotRunner";
import { createRunFolder } from "./slotFiles";

/** A package check's child never connects: module creation queries nothing. */
const CHECK_DATABASE_URL = "postgres://package-check@127.0.0.1:1/package-check";

/**
 * Starts a child that only runs the start checks on the run's packages, with no database and
 * throwaway secrets, and returns how it exits: a refusal is in the run folder's release step.
 */
export async function startPackageCheck(
  run: ClaimedRun,
  options: SlotRunnerOptions,
  {
    control,
    runsFolder,
    signal,
  }: {
    control: Pick<ControlTransport, "fetchBytes">;
    runsFolder: string;
    signal: AbortSignal;
  },
): Promise<ChildExit> {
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
  child.stdout.resume();
  child.stderr.resume();
  return child.exited;
}
