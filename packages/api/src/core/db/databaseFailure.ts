import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";

/** A database failure's identifying fields, the only parts of it a log line may carry. */
export interface DatabaseFailure {
  /** The SQLSTATE of the failure, such as `23503` for a broken foreign key. */
  pgCode?: string;
  constraint?: string;
}

/** The fields above from a failure Drizzle may have wrapped; empty for one that came from elsewhere. */
export function databaseFailureOf(error: unknown): DatabaseFailure {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  if (!(cause instanceof DatabaseError)) return {};
  return {
    ...(cause.code !== undefined && { pgCode: cause.code }),
    ...(cause.constraint !== undefined && { constraint: cause.constraint }),
  };
}
