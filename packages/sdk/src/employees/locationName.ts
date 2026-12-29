import { z } from "zod";

import { invalidInput } from "../applicationError";
import { fieldErrorsOf } from "../fieldErrors";

const NAME_MAX_LENGTH = 100;

/** A company location, such as an office or "Remote": a record type modules link to as `location`. */
export interface Location {
  id: string;
  /** Unique, ignoring case and surrounding spaces. */
  name: string;
}

/** A location name as stored: trimmed, 1 to 100 characters. */
export const locationNameSchema = z.string().trim().min(1).max(NAME_MAX_LENGTH);

/** A trimmed location name; throws `INVALID_INPUT` on the `name` field when blank or too long. */
export function parseLocationName(name: string): string {
  const result = locationSchema.safeParse({ name });
  if (!result.success) {
    throw invalidInput(fieldErrorsOf(result.error));
  }
  return result.data.name;
}

const locationSchema = z.object({ name: locationNameSchema });
