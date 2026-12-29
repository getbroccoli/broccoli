import { PERMISSION_PROFILES, type ProfileDefinitions } from "@getbroccoli/sdk/security";
import type { Orm, Transact } from "@getbroccoli/sdk/db";

import type { CustomFields } from "../../src/core/customFields";
import { createLogger } from "../../src/core/logger";
import {
  createDepartmentService,
  createEmployeeAvatarService,
  createEmployeeManagerService,
  createEmployeePermissionService,
  createEmployeeReadService,
  createEmployeeService,
  createLocationService,
  type DepartmentService,
  type EmployeeAvatarService,
  type EmployeeManagerService,
  type EmployeePermissionService,
  type EmployeeReadService,
  type EmployeeService,
  type LocationService,
} from "../../src/modules/employees";
import { customFieldsService } from "./customFieldsService";
import { testTransactor } from "./testTransactor";

/** Every employee service a person's actions reach, together. */
export type EmployeeServices = EmployeeService &
  EmployeeAvatarService &
  EmployeeReadService &
  EmployeeManagerService &
  EmployeePermissionService &
  DepartmentService &
  LocationService;

/** Every employee service on `orm`, with silent logs. */
export function employeeServices(
  orm: Orm,
  {
    transact = testTransactor(orm),
    customFields = customFieldsService(orm, []),
    profiles = PERMISSION_PROFILES,
  }: { transact?: Transact; customFields?: CustomFields; profiles?: ProfileDefinitions } = {},
): EmployeeServices {
  const dependencies = { orm, transact, logger: createLogger("silent") };
  return {
    ...createEmployeeService({ ...dependencies, customFields }),
    ...createEmployeeAvatarService(dependencies),
    ...createEmployeeReadService({ ...dependencies, customFields }),
    ...createEmployeeManagerService(dependencies),
    ...createEmployeePermissionService({ ...dependencies, profiles }),
    ...createLocationService(dependencies),
    ...createDepartmentService(dependencies),
  };
}
