import { RELEASE_IDENTITY } from "../domain";

/** Returns safe refusal text from preflight before the transaction takes the release lock. */
export interface ReleaseCapability {
  refusal(): Promise<string | null>;
}

export async function readReleasePreflight(
  releaseIdentity: string | undefined,
  capability: ReleaseCapability | undefined,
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
