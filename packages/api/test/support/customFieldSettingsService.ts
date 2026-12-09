import type { Orm } from "@getbroccoli/sdk/db";

import type { CustomFields } from "../../src/core/customFields";

/** The Settings service changing the fields these loaded custom fields serve. */
export function customFieldSettingsService(orm: Orm, customFields: CustomFields) {
  return customFields.settings;
}
