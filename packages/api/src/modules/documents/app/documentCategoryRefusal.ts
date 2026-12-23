import {
  ApplicationError,
  invalidInput,
  type ApplicationErrorCode,
  type Logger,
} from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { DocumentCategoryKind } from "../db";
import {
  DocumentCategoryNameTakenError,
  fitsCategoryKind,
  type DocumentVisibility,
} from "../domain";

/** Only the signed-in holder of the operation manages categories, never through someone else. */
export function requireCategoryManager(ctx: SecurityContext): void {
  ctx.requireOwnIdentity();
  ctx.require("documents.MANAGE_CATEGORIES");
}

/** The answer a category request gives when no category has its key. */
export const CATEGORY_NOT_FOUND = "No document category has this key.";

/** Why a category request was refused, for its log line. */
type DocumentCategoryRefusalReason =
  | "already_set_up"
  | "gaining_profiles_changed"
  | "has_documents"
  | "invalid_visibility"
  | "name_taken"
  | "none_chosen"
  | "not_found"
  | "one_access"
  | "only_place"
  | "order_changed"
  | "several_accesses"
  | "unknown_suggestion";

/** The identifiers a refusal names: keys and outcomes only, never a name (RULE31). */
interface DocumentCategoryRefusalIds {
  categoryKey?: string;
  kind?: DocumentCategoryKind;
}

/** Logs a refusal the caller answers with an error; never a category name (RULE31). */
export function logCategoryRefusal(
  logger: Logger,
  reason: DocumentCategoryRefusalReason,
  ids: DocumentCategoryRefusalIds = {},
): void {
  logger.warn({ ...ids, reason }, "Document category refused");
}

/** The refusal a caller sees, logged with the identifiers it named. */
export function refuseCategory(
  logger: Logger,
  code: ApplicationErrorCode,
  message: string,
  reason: DocumentCategoryRefusalReason,
  ids: DocumentCategoryRefusalIds = {},
): ApplicationError {
  logCategoryRefusal(logger, reason, ids);
  return new ApplicationError(code, message);
}

export function categoryNotFound(logger: Logger, key: string): ApplicationError {
  return refuseCategory(logger, "NOT_FOUND", CATEGORY_NOT_FOUND, "not_found", { categoryKey: key });
}

/** Runs a write that the name index may refuse, answering a taken name on the `name` field. */
export async function refuseTakenName<T>(logger: Logger, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (!(error instanceof DocumentCategoryNameTakenError)) throw error;
    logCategoryRefusal(logger, "name_taken");
    throw invalidInput([{ field: "name", code: "taken" }]);
  }
}

/** Refuses a visibility the kind has no use for, such as everyone for an employee's files. */
export function requireFittingVisibility(
  logger: Logger,
  visibility: DocumentVisibility,
  kind: DocumentCategoryKind,
): void {
  if (fitsCategoryKind(visibility, kind)) return;
  logCategoryRefusal(logger, "invalid_visibility", { kind });
  throw invalidInput([{ field: "visibility", code: "invalid_visibility" }]);
}
