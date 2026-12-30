import type { Logger } from "@getbroccoli/sdk";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { PERMISSION_PROFILES, type ProfileDefinitions } from "@getbroccoli/sdk/security";
import type { Orm } from "@getbroccoli/sdk/db";

import type { CustomFields } from "../../src/core/customFields";
import { createActingAsService } from "../../src/core/instance";
import { createLogger } from "../../src/core/logger";
import {
  createPermissionCheckService,
  employeeDirectory,
  employeeRecordType,
  invitedProfilesReader,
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
  const actingAs = createActingAsService({
    orm,
    directory: employeeDirectory(orm),
    readInvitedProfiles: invitedProfilesReader(orm),
    profiles,
    logger,
  });
  return createPermissionCheckService({
    orm,
    logger,
    profiles,
    recordTypes,
    actingAs,
  });
}
