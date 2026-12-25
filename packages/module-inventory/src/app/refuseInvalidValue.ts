import type { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";

/** Refuses a value saved on a record's page that `schema` refuses when the record is added. */
export function refuseInvalidValue(schema: z.ZodType, field: string, value: unknown): void {
  const message = schema.safeParse(value).error?.issues[0]?.message;
  if (message === undefined) return;
  throw new ApplicationError("INVALID_INPUT", message, [{ field, code: "invalid", message }]);
}
