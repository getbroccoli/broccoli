import type { ClaimedRun } from "../app";
import { buildDigest, MIGRATION_WITNESS_TTL_MS } from "../domain";
import type { ControlRequest } from "../http";
import type { RunPackage } from "./runPackages";
import { HEARTBEAT_INTERVAL_MS, type Send, sleep } from "./runSupervision";

export type ProveMigrations = (
  packages: readonly RunPackage[],
  databaseUrl: string,
  signal: AbortSignal,
  appliedPackageJournalsAllowed: boolean,
) => Promise<boolean>;

interface WitnessLaunchOptions {
  run: ClaimedRun;
  fetchPackages: (signal?: AbortSignal) => Promise<RunPackage[]>;
  stagePackages: (
    packages: readonly RunPackage[],
    guard: { requireCurrent: () => void; waitForHeartbeat?: () => Promise<void> },
  ) => Promise<string>;
  databaseUrl: string;
  stopping: AbortSignal;
  proveMigrations?: ProveMigrations;
  send: Send;
}

/** Keeps the required witness and claim current through staging, and returns the spawn check. */
export async function witnessLaunch(
  options: WitnessLaunchOptions,
): Promise<{ folder: string; requireCurrent: () => void }> {
  const { run, fetchPackages, stagePackages, databaseUrl, stopping, proveMigrations, send } =
    options;
  const { migrationWitness, migrationWitnessExpiresAt: expiresAt } = run;
  if (!migrationWitness) {
    const requireCurrent = () => stopping.throwIfAborted();
    return {
      folder: await stagePackages(await fetchPackages(), { requireCurrent }),
      requireCurrent,
    };
  }
  if (!proveMigrations || !run.build.releaseIdentity)
    throw new Error("Sandbox migration proof is unavailable");
  const finished = new AbortController();
  const proofFinished = new AbortController();
  const revoked = new AbortController();
  const { active, requireCurrent } = witnessDeadline(expiresAt, stopping, revoked.signal);
  const signal = AbortSignal.any([active, proofFinished.signal]);
  requireCurrent();
  const readClaim = async () =>
    (await send({ method: "GET", path: "/v1/run", credential: run.credential, signal: active }))
      ?.status;
  const heartbeat = watchClaim(readClaim, AbortSignal.any([active, finished.signal]), revoked);
  let folder: string;
  try {
    const packages = await fetchPackages(signal);
    requireCurrent();
    const verified = await proveMigrations(
      packages,
      databaseUrl,
      signal,
      run.appliedPackageJournalsAllowed,
    );
    requireCurrent();
    if (verified) await acknowledgeWitness(send, requireCurrent, { run, signal });
    proofFinished.abort();
    folder = await stagePackages(packages, { requireCurrent, waitForHeartbeat: heartbeat.pending });
  } finally {
    proofFinished.abort();
    finished.abort();
    await heartbeat.retired;
  }
  requireCurrent();
  if ((await readClaim()) !== 200) throw new Error("Live did not confirm the sandbox claim");
  return { folder, requireCurrent };
}

function witnessDeadline(
  expiresAt: number | undefined,
  stopping: AbortSignal,
  revoked: AbortSignal,
) {
  const now = Date.now();
  if (typeof expiresAt !== "number" || !Number.isSafeInteger(expiresAt) || expiresAt <= now)
    throw new Error("Sandbox migration claim has no remaining time");

  const timeout = AbortSignal.timeout(Math.min(expiresAt - now, MIGRATION_WITNESS_TTL_MS));
  const active = AbortSignal.any([stopping, timeout, revoked]);
  return {
    active,
    requireCurrent: () => {
      active.throwIfAborted();
      if (Date.now() >= expiresAt) throw new Error("Sandbox migration claim expired");
    },
  };
}

async function acknowledgeWitness(
  send: Send,
  requireCurrent: () => void,
  { run, signal }: { run: ClaimedRun; signal: AbortSignal },
) {
  const submission: ControlRequest = {
    method: "POST",
    path: "/v1/run/migration-witness",
    credential: run.credential,
    signal,
    body: {
      ...run.migrationWitness,
      runId: run.id,
      releaseIdentity: run.build.releaseIdentity,
      buildDigest: buildDigest(run.build),
    },
  };
  requireCurrent();
  const first = await send(submission);
  requireCurrent();
  const receipt = first ?? (await send(submission));
  requireCurrent();
  if (receipt?.status !== 200) throw new Error("Live refused the sandbox migration receipt");
}

function watchClaim(
  readClaim: () => Promise<number | undefined>,
  signal: AbortSignal,
  revoked: AbortController,
) {
  let pending = Promise.resolve();
  const retired = (async () => {
    while (!signal.aborted) {
      await sleep(HEARTBEAT_INTERVAL_MS, signal);
      if (signal.aborted) return;
      // Routine shutdown wakes the loop but lets an outstanding reply report revocation.
      pending = readClaim().then((status) => {
        if (status === 401) revoked.abort(new Error("Sandbox migration claim was revoked"));
      });
      await pending;
    }
  })();
  return { retired, pending: () => pending };
}
