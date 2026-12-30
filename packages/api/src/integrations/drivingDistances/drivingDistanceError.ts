/** Why Google refused a key, as its owner can fix it. */
export type GoogleKeyRefusal = "rejected" | "routes_api_off" | "billing_off" | "restricted";

/**
 * A lookup without an answer. Never carries Google's or `fetch`'s own text, which may quote an
 * address or the key.
 */
export class DrivingDistanceError extends Error {
  constructor(
    /** The HTTP status; null when nothing answered. */
    readonly status: number | null,
    readonly keyRefusal: GoogleKeyRefusal | null = null,
  ) {
    super(status === null ? "No answer" : `Answered ${status}`);
    this.name = "DrivingDistanceError";
  }
}
