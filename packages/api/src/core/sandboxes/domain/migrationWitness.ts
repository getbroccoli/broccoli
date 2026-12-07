import { createHash } from "node:crypto";
import { z } from "zod";

import { RELEASE_IDENTITY } from "./releaseIdentity";

/** Includes archive checks, the bounded migration step, and delivery of its receipt. */
export const MIGRATION_WITNESS_TTL_MS = 60_000;

const claim = z.object({
  preparationGeneration: z.uuid(),
  launchGeneration: z.string().regex(/^[0-9a-f]{64}$/),
});

export const migrationReceipt = claim
  .extend({
    runId: z.uuid(),
    buildDigest: z.string().regex(RELEASE_IDENTITY),
    releaseIdentity: z.string().regex(RELEASE_IDENTITY),
  })
  .strict();

export type MigrationClaim = z.infer<typeof claim>;
export type MigrationReceipt = z.infer<typeof migrationReceipt>;

export type MigrationWitness = { formatVersion: 1 } & (
  | { state: "PREPARING" | "PREPARED"; preparationGeneration: string }
  | ({ reachedReady?: true } & (
      | (MigrationClaim & { state: "CLAIMED"; expiresAt: number })
      | (Omit<MigrationReceipt, "runId"> & { state: "ACKNOWLEDGED" })
    ))
);

/** Binds evidence to the current credential without exposing its hash. */
export function migrationLaunchGeneration(credentialHash: string): string {
  return createHash("sha256").update(`broccoli.migration-witness:${credentialHash}`).digest("hex");
}
