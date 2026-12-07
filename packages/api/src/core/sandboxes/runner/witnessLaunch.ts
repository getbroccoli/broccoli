import type { ClaimedRun } from "../app";
import { buildDigest, MIGRATION_WITNESS_TTL_MS } from "../domain";
import type { RunPackage } from "./runPackages";
import { HEARTBEAT_INTERVAL_MS, type Send, sleep } from "./runSupervision";

export type ProveMigrations = (
  packages: readonly RunPackage[],
  databaseUrl: string,
  signal: AbortSignal,
) => Promise<boolean>;

/** An eligible declared build cannot enter the child launcher until live accepts its receipt. */
export async function witnessLaunch({
  run,
  packages,
  databaseUrl,
  stopping,
  proveMigrations,
  send,
}: {
  run: ClaimedRun;
  packages: readonly RunPackage[];
  databaseUrl: string;
  stopping: AbortSignal;
  proveMigrations?: ProveMigrations;
  send: Send;
}): Promise<void> {
  if (!run.migrationWitness) return;
  if (!proveMigrations || !run.build.releaseIdentity)
    throw new Error("Sandbox migration proof is unavailable");
  const finished = new AbortController();
  const signal = AbortSignal.any([
    stopping,
    finished.signal,
    AbortSignal.timeout(MIGRATION_WITNESS_TTL_MS),
  ]);
  const heartbeat = watchClaim(run.credential, send, signal, finished);
  try {
    const verified = await proveMigrations(packages, databaseUrl, signal);
    signal.throwIfAborted();
    if (!verified) return;
    const request = {
      method: "POST" as const,
      path: "/v1/run/migration-witness",
      credential: run.credential,
      body: {
        ...run.migrationWitness,
        runId: run.id,
        releaseIdentity: run.build.releaseIdentity,
        buildDigest: buildDigest(run.build),
      },
    };
    const first = await send(request);
    signal.throwIfAborted();
    const receipt = first ?? (await send(request));
    signal.throwIfAborted();
    if (receipt?.status !== 200) throw new Error("Live refused the sandbox migration receipt");
  } finally {
    finished.abort();
    await heartbeat;
  }
}

async function watchClaim(
  credential: string,
  send: Send,
  signal: AbortSignal,
  finished: AbortController,
) {
  while (!signal.aborted) {
    await sleep(HEARTBEAT_INTERVAL_MS, signal);
    if (signal.aborted) return;
    if ((await send({ method: "GET", path: "/v1/run", credential }))?.status === 401)
      finished.abort();
  }
}
