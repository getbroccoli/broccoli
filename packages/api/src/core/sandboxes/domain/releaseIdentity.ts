export const RELEASE_IDENTITY = /^sha256:[0-9a-f]{64}$/;

/** A versioned descriptor from the trusted app image. */
export function packagedReleaseIdentity(value: unknown): string | undefined {
  if (
    value !== null &&
    typeof value === "object" &&
    "formatVersion" in value &&
    value.formatVersion === 1 &&
    "identity" in value &&
    typeof value.identity === "string" &&
    RELEASE_IDENTITY.test(value.identity)
  ) {
    return value.identity;
  }
  return undefined;
}
