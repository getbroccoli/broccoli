import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";

import { invalidInput } from "../applicationError";

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
/** A foreign key with `ON DELETE RESTRICT`, or with `NO ACTION`, refused the write. */
const RESTRICT_VIOLATION = "23001";

/**
 * True when `error` (a node-postgres error, possibly wrapped by Drizzle) is a unique
 * violation of `constraint`, so a repository can turn it into a domain error.
 */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  return (
    cause instanceof DatabaseError &&
    cause.code === UNIQUE_VIOLATION &&
    cause.constraint === constraint
  );
}

/**
 * What a repository throws when a write of a unique `name` fails: `INVALID_INPUT` with `name` taken
 * when `error` violates `constraint`, otherwise `error` itself.
 */
export function nameTakenOr(error: unknown, constraint: string): unknown {
  return isUniqueViolation(error, constraint)
    ? invalidInput([{ field: "name", code: "taken" }])
    : error;
}

/**
 * True when `error` (a node-postgres error, possibly wrapped by Drizzle) is a foreign key violation,
 * of `constraint` when one is named.
 */
export function isForeignKeyViolation(error: unknown, constraint?: string): boolean {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  return (
    cause instanceof DatabaseError &&
    (cause.code === FOREIGN_KEY_VIOLATION || cause.code === RESTRICT_VIOLATION) &&
    (constraint === undefined || cause.constraint === constraint)
  );
}
