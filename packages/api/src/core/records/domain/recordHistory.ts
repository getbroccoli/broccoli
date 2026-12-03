import { z } from "zod";
import { invalidInput } from "@broccoli/sdk";

const REASON_MAX_LENGTH = 500;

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
