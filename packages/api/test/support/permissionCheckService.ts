import type { Logger } from "@getbroccoli/sdk";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { PERMISSION_PROFILES, type ProfileDefinitions } from "@getbroccoli/sdk/security";
import type { Orm } from "@getbroccoli/sdk/db";

import type { CustomFields } from "../../src/core/customFields";
import { createLogger } from "../../src/core/logger";
import {
  createPermissionCheckService,
  employeeRecordType,
  type PermissionCheckService,
} from "../../src/modules/employees";
import { customFieldsService } from "./customFieldsService";

/** The permission check on `orm` with test defaults, like `employeeServices`. */
export function permissionCheckService(
  orm: Orm,
  {
    customFields = customFieldsService(orm, []),
    logger = createLogger("silent"),
    profiles = PERMISSION_PROFILES,
    recordTypes = () => customFields.addTo({ employee: employeeRecordType(orm) }),
  }: {
    customFields?: CustomFields;
    logger?: Logger;
    profiles?: ProfileDefinitions;
    recordTypes?: () => RecordTypeRegistry;
  } = {},
): PermissionCheckService {
  return createPermissionCheckService({
    orm,
    logger,
    profiles,
    recordTypes,
  });
}
