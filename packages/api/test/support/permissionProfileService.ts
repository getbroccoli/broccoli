import { PERMISSION_PROFILES, type ProfileDefinitions } from "@broccoli/sdk/security";
import type { Orm, Transact } from "@broccoli/sdk/db";

import { createLogger } from "../../src/core/logger";
import {
  createPermissionProfileService,
  type PermissionProfileService,
} from "../../src/modules/permissions";
import { testTransactor } from "./testTransactor";

/** The permission profile service on `orm` with test defaults, like `employeeServices`. */
export function permissionProfileService(
  orm: Orm,
  {
    transact = testTransactor(orm),
    profiles = PERMISSION_PROFILES,
  }: { transact?: Transact; profiles?: ProfileDefinitions } = {},
): PermissionProfileService {
  return createPermissionProfileService({
    orm,
    transact,
    logger: createLogger("silent"),
    profiles,
  });
}
