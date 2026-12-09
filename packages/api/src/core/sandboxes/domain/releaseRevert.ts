import { z } from "zod";

export const RELEASE_REVERT_REFUSALS = [
  "REQUESTER_NO_LONGER_OWNER",
  "CHANGED_AFTER_CONFIRMATION",
  "IMAGE_CHANGED",
  "PREVIOUS_BACKUP_UNAVAILABLE",
  "UNDO_BACKUP_SPACE",
  "UNDO_BACKUP_FAILED",
  "RESTORE_FAILED",
] as const;
export type ReleaseRevertRefusal = (typeof RELEASE_REVERT_REFUSALS)[number];

/** A requested revert and its outcome, stored on the release row; both null outcomes mean pending. */
export const releaseRevert = z.strictObject({
  requestedBy: z.string().min(1),
  requestedAt: z.iso.datetime(),
  evidence: z.string().regex(/^\d+$/),
  refusal: z.enum(RELEASE_REVERT_REFUSALS).nullable(),
  revertedAt: z.iso.datetime().nullable(),
});

export type ReleaseRevert = z.infer<typeof releaseRevert>;

/** A revert neither refused nor put back: live has accepted it and has not finished it. */
export function isPendingRevert(revert: ReleaseRevert | null): boolean {
  return revert !== null && revert.refusal === null && revert.revertedAt === null;
}
