import { ApplicationError } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";

import { sandboxRepository, type StoredSandbox, type StoredSandboxRun } from "../db";
import {
  migrationLaunchGeneration,
  MIGRATION_WITNESS_TTL_MS,
  type MigrationReceipt,
} from "../domain";
import type { RunEnding } from "./sandboxRunEnding";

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

export async function claimRunWithWitness(
  { transact, clock, ending }: { transact: Transact; clock: () => Date; ending: RunEnding },
  selected: Pick<StoredSandboxRun, "id" | "sandboxId">,
  hash: string,
) {
  const result = await transact(async (tx) => {
    const runs = sandboxRepository(tx);
    if (!(await runs.lock(selected.sandboxId))) return null;
    const run = await runs.findRun(selected.id);
    if (!run) return null;
    // A preparing run is claimed once, only to check its packages: no witness, no state change.
    if (run.state === "PREPARING") {
      const checked = await runs.claimPackageCheck(run.id, hash);
      return { ended: null, claimed: checked && { ...checked, witness: undefined } };
    }
    if (run.state === "RELEASING" && firstHandoverUncertain(run)) {
      // The first claim may already have reached the sandbox database.
      const ended = await ending.endIn(tx, {
        runId: run.id,
        reason: "FAILED",
        migrations: { releaseStep: "START_FAILED" },
      });
      return { ended, claimed: null };
    }
    const exact = run.build.releaseIdentity !== undefined;
    const witness = claimMigrationWitness(run, hash, clock());
    const claimed = await runs.claimRun(run.id, hash, {
      exact,
      witness: witness ?? (run.state === "READY" ? witnessAfterReady(run) : undefined),
    });
    if (claimed && exact) tx.publish("sandboxes.run_claimed", { runId: run.id, slot: run.slot });
    return { ended: null, claimed: claimed && { ...claimed, witness } };
  });
  if (result?.ended) ending.logEnded([result.ended]);
  return result?.claimed ?? null;
}

/** A claimed first handover may already have changed the prepared database. */
export function requireReusableSandbox(sandbox: StoredSandbox, run?: StoredSandboxRun | null) {
  if (sandbox.preparedAt && run && firstHandoverUncertain(run)) {
    throw new ApplicationError(
      "CONFLICT",
      "This sandbox did not finish its first package startup. Reset it before starting or updating it again. Reset replaces its data with fresh demo data.",
    );
  }
}

/** A genuine READY survives credential rotation and termination without attesting a new claim. */
export function witnessAfterReady(run: StoredSandboxRun) {
  const witness = run.migrationWitness;
  if (witness?.state === "CLAIMED" || witness?.state === "ACKNOWLEDGED") {
    return { ...witness, reachedReady: true as const };
  }
}

function firstHandoverUncertain(run: StoredSandboxRun): boolean {
  const witness = run.migrationWitness;
  return (
    (witness?.state === "CLAIMED" || witness?.state === "ACKNOWLEDGED") &&
    !witness.reachedReady &&
    run.state !== "READY" &&
    // Older runs may retain the image attested only by READY before the marker was added.
    (run.attestedReleaseIdentity === null ||
      run.attestedReleaseIdentity !== run.build.releaseIdentity)
  );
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
