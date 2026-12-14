import { z } from "zod";
import { invalidInput } from "@getbroccoli/sdk";
import type { AuthorKind, FieldChange } from "@getbroccoli/sdk/records";

const REASON_MAX_LENGTH = 500;

/** A person made the change, in the browser or through their connected agent. */
export function isUserAuthor(kind: AuthorKind): boolean {
  return kind === "SIGNED_IN_USER" || kind === "CONNECTED_AGENT";
}

/**
 * The `changeReason` an input sends with a change, kept as the line's reason: trimmed, at most
 * 500 characters, null when blank. Named so it never reads as a field of the record.
 */
export const changeReasonSchema = z
  .string()
  .trim()
  .max(REASON_MAX_LENGTH)
  .nullish()
  .transform((reason) => reason || null);

/** Validates a change's reason alone, as `changeReasonSchema` does; throws `INVALID_INPUT` when too long. */
export function parseChangeReason(changeReason: string | null | undefined): string | null {
  const result = changeReasonSchema.safeParse(changeReason);
  if (!result.success) {
    throw invalidInput([{ field: "changeReason", code: "too_long" }]);
  }
  return result.data;
}

/**
 * A stored change that also names the fields an update sent unchanged, whose readers alone may read
 * its line's reason; it is never shown.
 */
export interface GuardedFieldChange extends FieldChange {
  reasonGuard?: readonly string[];
}

/** The changes with `guard` kept on the first, as `GuardedFieldChange` says; unchanged when either is empty. */
export function withReasonGuard(changes: FieldChange[], guard: readonly string[]): FieldChange[] {
  const [first, ...rest] = changes;
  if (!first || guard.length === 0) return changes;
  const guarded: GuardedFieldChange = { ...first, reasonGuard: guard };
  return [guarded, ...rest];
}

/** The change as readers get it, without its guard. */
export function withoutReasonGuard<Change extends GuardedFieldChange>(
  change: Change,
): Omit<Change, "reasonGuard"> {
  const shown = { ...change };
  delete shown.reasonGuard;
  return shown;
}
