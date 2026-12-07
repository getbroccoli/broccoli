import { z } from "zod";
import { fieldErrorsOf, invalidInput } from "@broccoli/sdk";

/** A named part of the company each person may belong to, one at a time. */
export interface Department {
  id: string;
  /** Unique, ignoring case and surrounding spaces. */
  name: string;
}

/** Another department already has this name, ignoring case and surrounding spaces. */
export class DepartmentNameTakenError extends Error {
  constructor() {
    super("Another department already has this name");
    this.name = "DepartmentNameTakenError";
  }
}

/** The longest name Settings accepts, shared with a location's name. */
const NAME_MAX_LENGTH = 100;

/** A department name as stored: trimmed, 1 to 100 characters. */
export const departmentNameSchema = z.string().trim().min(1).max(NAME_MAX_LENGTH);

/** A trimmed department name; throws `INVALID_INPUT` on the `name` field when blank or too long. */
export function parseDepartmentName(name: string): string {
  const result = departmentSchema.safeParse({ name });
  if (!result.success) {
    throw invalidInput(fieldErrorsOf(result.error));
  }
  return result.data.name;
}

const departmentSchema = z.object({ name: departmentNameSchema });
