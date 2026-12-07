import type { ClaimedRun } from "../app";
import { buildDigest, MIGRATION_WITNESS_TTL_MS } from "../domain";
import type { ControlRequest } from "../http";
import type { RunPackage } from "./runPackages";
import { HEARTBEAT_INTERVAL_MS, type Send, sleep } from "./runSupervision";

export type ProveMigrations = (
  packages: readonly RunPackage[],
  databaseUrl: string,
  signal: AbortSignal,
) => Promise<boolean>;

/** Fetches the build and completes its required witness before handing it to the child. */
export async function witnessLaunch({
  run,
  fetchPackages,
  databaseUrl,
  stopping,
  proveMigrations,
  send,
}: {
  run: ClaimedRun;
  fetchPackages: (signal?: AbortSignal) => Promise<RunPackage[]>;
  databaseUrl: string;
  stopping: AbortSignal;
  proveMigrations?: ProveMigrations;
  send: Send;
}): Promise<RunPackage[]> {
  const { migrationWitness, migrationWitnessExpiresAt: expiresAt } = run;
  if (!migrationWitness) return fetchPackages();
  if (!proveMigrations || !run.build.releaseIdentity)
    throw new Error("Sandbox migration proof is unavailable");
  const finished = new AbortController();
  const revoked = new AbortController();
  const { active, requireCurrent } = witnessDeadline(expiresAt, stopping, revoked.signal);
  const signal = AbortSignal.any([active, finished.signal]);
  requireCurrent();
  const heartbeat = watchClaim(run.credential, send, { signal, active, revoked });
  let packages: RunPackage[];
  try {
    packages = await fetchPackages(signal);
    requireCurrent();
    const verified = await proveMigrations(packages, databaseUrl, signal);
    requireCurrent();
    if (verified) {
      await acknowledgeWitness(send, requireCurrent, {
        credential: run.credential,
        signal,
        body: {
          ...migrationWitness,
          runId: run.id,
          releaseIdentity: run.build.releaseIdentity,
          buildDigest: buildDigest(run.build),
        },
      });
    }
  } finally {
    finished.abort();
    await heartbeat;
  }
  requireCurrent();
  return packages;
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
  request: Omit<ControlRequest, "method" | "path">,
) {
  const submission: ControlRequest = {
    ...request,
    method: "POST",
    path: "/v1/run/migration-witness",
  };
  requireCurrent();
  const first = await send(submission);
  requireCurrent();
  const receipt = first ?? (await send(submission));
  requireCurrent();
  if (receipt?.status !== 200) throw new Error("Live refused the sandbox migration receipt");
}

async function watchClaim(
  credential: string,
  send: Send,
  {
    signal,
    active,
    revoked,
  }: { signal: AbortSignal; active: AbortSignal; revoked: AbortController },
) {
  while (!signal.aborted) {
    await sleep(HEARTBEAT_INTERVAL_MS, signal);
    if (signal.aborted) return;
    // Routine shutdown wakes the loop but lets an outstanding reply report revocation.
    if (
      (await send({ method: "GET", path: "/v1/run", credential, signal: active }))?.status === 401
    )
      revoked.abort(new Error("Sandbox migration claim was revoked"));
  }
}
