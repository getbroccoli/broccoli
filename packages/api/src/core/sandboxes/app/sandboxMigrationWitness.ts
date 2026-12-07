import type { Transact } from "@broccoli/sdk/db";

import { sandboxRepository, type StoredSandboxRun } from "../db";
import {
  migrationLaunchGeneration,
  MIGRATION_WITNESS_TTL_MS,
  type MigrationReceipt,
} from "../domain";

/** Only the first claim of a freshly prepared package build can earn a receipt. */
function claimMigrationWitness(run: StoredSandboxRun, hash: string, now: Date) {
  if (
    run.state !== "RELEASING" ||
    run.credentialHash ||
    !run.build.releaseIdentity ||
    run.build.packages.length === 0 ||
    run.migrationWitness?.state !== "PREPARED"
  )
    return undefined;
  return {
    ...run.migrationWitness,
    state: "CLAIMED" as const,
    launchGeneration: migrationLaunchGeneration(hash),
    expiresAt: now.getTime() + MIGRATION_WITNESS_TTL_MS,
  };
}

export function claimRunWithWitness(
  transact: Transact,
  selected: Pick<StoredSandboxRun, "id" | "sandboxId">,
  hash: string,
  clock: () => Date,
) {
  return transact(async (tx) => {
    const runs = sandboxRepository(tx);
    if (!(await runs.lock(selected.sandboxId))) return null;
    const run = await runs.findRun(selected.id);
    if (!run) return null;
    const exact = run.build.releaseIdentity !== undefined;
    const witness = claimMigrationWitness(run, hash, clock());
    const claimed = await runs.claimRun(run.id, hash, { exact, witness });
    if (claimed && exact) tx.publish("sandboxes.run_claimed", { runId: run.id, slot: run.slot });
    return claimed && { ...claimed, witness };
  });
}

export function hasCurrentMigrationWitness(run: StoredSandboxRun): boolean {
  const witness = run.migrationWitness;
  return (
    witness?.state === "ACKNOWLEDGED" &&
    run.credentialHash !== null &&
    witness.launchGeneration === migrationLaunchGeneration(run.credentialHash) &&
    witness.releaseIdentity === run.build.releaseIdentity &&
    witness.buildDigest === run.buildDigest
  );
}

/** Validates the exact current claim and makes the handover durable before the child starts. */
export async function recordMigrationWitness(
  transact: Transact,
  sandboxId: string,
  hash: string,
  { runId, ...receipt }: MigrationReceipt,
  clock: () => Date,
) {
  return transact(async (tx) => {
    const runs = sandboxRepository(tx);
    if (!(await runs.lock(sandboxId))) return false;
    const found = await runs.findByCredential(hash);
    const run = found?.run;
    if (
      !run ||
      run.sandboxId !== sandboxId ||
      run.id !== runId ||
      run.state !== "RELEASING" ||
      run.buildDigest !== receipt.buildDigest ||
      run.build.releaseIdentity !== receipt.releaseIdentity ||
      receipt.launchGeneration !== migrationLaunchGeneration(hash)
    )
      return false;
    const witness = run.migrationWitness;
    if (
      (witness?.state !== "CLAIMED" && witness?.state !== "ACKNOWLEDGED") ||
      witness.preparationGeneration !== receipt.preparationGeneration ||
      witness.launchGeneration !== receipt.launchGeneration
    )
      return false;
    if (witness.state === "ACKNOWLEDGED") return "retry" as const;
    if (witness.expiresAt <= clock().getTime()) return false;
    await runs.setMigrationWitness(runId, { formatVersion: 1, state: "ACKNOWLEDGED", ...receipt });
    return "recorded" as const;
  });
}
