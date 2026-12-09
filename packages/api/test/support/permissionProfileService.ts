import { PERMISSION_PROFILES, type ProfileDefinitions } from "@getbroccoli/sdk/security";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import type { CustomFields } from "../../src/core/customFields";
import { createLogger } from "../../src/core/logger";
import type { DeclaredOperation } from "../../src/core/security";
import { employeeRecordType } from "../../src/modules/employees";
import {
  createPermissionProfileService,
  type PermissionProfileService,
} from "../../src/modules/permissions";
import { customFieldsService } from "./customFieldsService";
import { testTransactor } from "./testTransactor";

export { permissionCheckService } from "./permissionCheckService";

/** The permission profile service on `orm` with test defaults, like `employeeServices`. */
export function permissionProfileService(
  orm: Orm,
  {
    transact = testTransactor(orm),
    profiles = PERMISSION_PROFILES,
    declaredOperations = [],
    customFields = customFieldsService(orm, []),
    recordTypes = () => customFields.addTo({ employee: employeeRecordType(orm) }),
  }: {
    transact?: Transact;
    profiles?: ProfileDefinitions;
    declaredOperations?: readonly DeclaredOperation[];
    customFields?: CustomFields;
    recordTypes?: () => RecordTypeRegistry;
  } = {},
): PermissionProfileService {
  return createPermissionProfileService({
    orm,
    transact,
    logger: createLogger("silent"),
    profiles,
    declaredOperations,
    customFields,
    recordTypes,
  });
}
