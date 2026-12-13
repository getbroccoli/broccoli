import { z } from "zod";

/** A module identifier as admitted by a package manifest and stored in Postgres. */
export const moduleIdSchema = z
  .string()
  .min(1)
  .refine((id) => id.isWellFormed() && !id.includes("\0"));
