import type { Orm } from "@broccoli/sdk/db";

import { type CustomFields, createCustomFieldSettingsService } from "../../src/core/customFields";
import { createLogger } from "../../src/core/logger";
import { testTransactor } from "./testTransactor";

/** The Settings service changing the fields these loaded custom fields serve. */
export function customFieldSettingsService(orm: Orm, customFields: CustomFields) {
  return createCustomFieldSettingsService({
    orm,
    customFields,
    logger: createLogger("silent"),
    transact: testTransactor(orm),
  });
}
