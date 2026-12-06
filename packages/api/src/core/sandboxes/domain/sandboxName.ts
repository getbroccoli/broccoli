import { z } from "zod";
import { fieldErrorsOf, invalidInput } from "@broccoli/sdk";

const NAME_MAX_LENGTH = 100;
const sandboxSchema = z.object({ name: z.string().trim().min(1).max(NAME_MAX_LENGTH) });

/** A trimmed sandbox name; throws `INVALID_INPUT` on the `name` field when blank or too long. */
export function parseSandboxName(name: string): string {
  const result = sandboxSchema.safeParse({ name });
  if (!result.success) {
    throw invalidInput(fieldErrorsOf(result.error));
  }
  return result.data.name;
}
