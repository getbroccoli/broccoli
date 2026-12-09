import type { Transact } from "@getbroccoli/sdk/db";

import type { BackupIdentity, CompletedBackup } from "../domain";
import { RELEASE_IDENTITY } from "../domain";

/** A supported installation supplies both preflight and its fenced request transaction. */
export interface ReleaseCapability {
  /** Returns safe text before the transaction takes the release lock. */
  refusal(): Promise<string | null>;
  /** The completed backup of this attempt, or null when it is missing or unverifiable. */
  readBackup(identity: BackupIdentity): Promise<CompletedBackup | null>;
  /** Keeps the installation writer held through the request commit. */
  transact: Transact;
}

export async function readReleasePreflight(
  releaseIdentity: string | undefined,
  capability: Pick<ReleaseCapability, "refusal"> | undefined,
): Promise<{ refusal: string | null } | { error: unknown }> {
  if (!capability || !releaseIdentity || !RELEASE_IDENTITY.test(releaseIdentity)) {
    return { refusal: RELEASE_UNAVAILABLE };
  }
  try {
    return { refusal: await capability.refusal() };
  } catch (error) {
    // A racing request may commit even if this caller's external preflight fails.
    return { error };
  }
}

export const RELEASE_UNAVAILABLE = "This installation cannot release builds.";
