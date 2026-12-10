import {
  createCustomFields as createCoreCustomFields,
  type CustomFields,
} from "../../../core/customFields";
import { appendFieldNamesRemoved } from "./permissionProfileHistory";

/**
 * The custom fields of a build, wired with the permission profiles' history: deleting a field that
 * a profile's grants name appends their line in the delete's transaction.
 */
export function createCustomFieldsWithProfileHistory(
  dependencies: Omit<Parameters<typeof createCoreCustomFields>[0], "appendFieldNamesRemoved">,
): CustomFields {
  return createCoreCustomFields({ ...dependencies, appendFieldNamesRemoved });
}
