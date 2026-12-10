import { isPendingRevert, type ReleaseRevert } from "./releaseRevert";

export const PUBLISH_OUTCOMES = [
  "PUBLISH_IN_PROGRESS",
  "PUBLISHED",
  "PUBLISH_UNDO_IN_PROGRESS",
  "PUBLISH_UNDONE",
  "PUBLISH_FAILED_AND_PUT_BACK",
  "PUBLISH_REFUSED_NOTHING_CHANGED",
] as const;
export type PublishOutcome = (typeof PUBLISH_OUTCOMES)[number];

type PublishPhase =
  | "RELEASE_REQUESTED"
  | "RELEASE_ACTIVATED"
  | "RELEASED"
  | "RELEASE_REVERTED"
  | "RELEASE_FAILED"
  | "RELEASE_REFUSED";

/** What one publish attempt came to, from its release phase and its undo request. */
export function publishOutcomeOf({
  phase,
  revert,
}: {
  phase: PublishPhase | null;
  revert: ReleaseRevert | null;
}): PublishOutcome {
  switch (phase) {
    case "RELEASED":
      return isPendingRevert(revert) ? "PUBLISH_UNDO_IN_PROGRESS" : "PUBLISHED";
    case "RELEASE_REVERTED":
      return "PUBLISH_UNDONE";
    case "RELEASE_FAILED":
      return "PUBLISH_FAILED_AND_PUT_BACK";
    case "RELEASE_REFUSED":
      return "PUBLISH_REFUSED_NOTHING_CHANGED";
    default:
      return "PUBLISH_IN_PROGRESS";
  }
}
