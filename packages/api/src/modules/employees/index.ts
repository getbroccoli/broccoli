import { readFileSync } from "node:fs";

import express from "express";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { TermsPartPort } from "@getbroccoli/sdk/employees";
import type { ProfileDefinitions } from "@getbroccoli/sdk/security";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import type { Mode } from "../../core/env";
import type { CustomFields } from "../../core/customFields";
import { createActingAsService } from "../../core/instance";
import {
  type BankAccountService,
  createDepartmentService,
  createEmployeeAvatarService,
  createEmployeeManagerService,
  createEmployeePermissionService,
  createEmployeeReadService,
  createEmployeeService,
  createEmployeeTermsService,
  createEmployeeWorkingPatternService,
  createLocationService,
  createOwnWorkingWeekService,
  createPermissionCheckService,
  createTermsPublishService,
  createTermsService,
  createWorkingPatternService,
  type EmployeeInviteService,
  employeeDirectory,
  employeeRecordType,
  employeesCsvExport,
  invitedProfilesReader,
  locationRecordType,
  termsRecordType,
} from "./app";
import { invitePlugin } from "./betterAuth";
import { avatarFileOperations } from "./avatarFileOperations";
import { createResolvers, employeeLoaders, withBankAccountResolvers } from "./graphql";
import { avatarRouter, inviteRateLimit } from "./http";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";

// Public values.
export {
  createBankAccountService,
  createDepartmentService,
  createEmployeeAvatarService,
  createEmployeeInviteService,
  createEmployeeManagerService,
  createEmployeePermissionService,
  createEmployeeReadService,
  createEmployeeService,
  createEmployeesHandle,
  createEmployeeSetupService,
  createSandboxPeopleService,
  createWorkingPatternService,
  createEmployeeTermsService,
  createEmployeeWorkingPatternService,
  createLocationService,
  createOwnWorkingWeekService,
  createPermissionCheckService,
  createTermsPublishService,
  createTermsService,
  EMPLOYEE_TRIGGERING_EVENTS,
  employeeDirectory,
  employeeRecordType,
  invitedProfilesReader,
  locationRecordType,
  securityForWrite,
  termsRecordType,
} from "./app";
export {
  createNotificationPeopleAdapter,
  createPeopleAdapter,
  createRecordAuthorEmployees,
  createRecordPersonNames,
  createWorkingCalendarsAdapter,
} from "./adapters";
export { employeeFieldErrors, parseEmployeeField, parseNewEmployee } from "./domain";

// Public types.
export type {
  BankAccountService,
  BankDetails,
  DepartmentService,
  EmployeeAvatarService,
  EmployeeInviteService,
  EmployeeManagerService,
  EmployeePermissionService,
  EmployeeListArgs,
  EmployeeReadService,
  EmployeeService,
  EmployeeSetupService,
  ImportedEmployees,
  InviteDetails,
  EmployeeTermsService,
  EmployeeWorkingPatternService,
  LocationService,
  OwnWorkingWeekService,
  PermissionCheck,
  PermissionCheckInput,
  PermissionCheckService,
  TermsOverview,
} from "./app";
export type { EmployeeOrder, EmployeeOrderField, NewEmployee, NewEmployeeInput } from "./domain";

/**
 * The people who work for the company: create, change, remove and list them, keep their history,
 * serve their avatars, and invite them to sign in.
 */
// eslint-disable-next-line broccoli/max-lines-per-function -- the module's composition root
export function employeesModule({
  mode,
  invites,
  bankAccounts,
  termsParts,
  customFields,
  profiles,
  recordTypes,
  ...dependencies
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  mode: Mode;
  /** Built by startup, which setup's last step shares. */
  invites: EmployeeInviteService;
  /** People's bank details, built by startup beside the invites with the mail settings. */
  bankAccounts: BankAccountService;
  /** What other modules keep on terms, such as time off rules: locked, copied and published with them. */
  termsParts: readonly TermsPartPort[];
  /** Checks and reads the custom fields modules add to employees. */
  customFields: CustomFields;
  /** The build's permission profiles: the ones admins give, and what acting as someone applies. */
  profiles: ProfileDefinitions;
  /** Every record type the build registers, known once all modules are made. */
  recordTypes: () => RecordTypeRegistry;
}): BuiltInModuleManifest {
  const services = {
    ...createEmployeeService({ ...dependencies, customFields }),
    ...createEmployeeAvatarService(dependencies),
    ...createEmployeeReadService({ ...dependencies, customFields, recordTypes }),
    ...createEmployeeManagerService(dependencies),
    ...createEmployeePermissionService({ ...dependencies, profiles }),
    ...createDepartmentService(dependencies),
    ...createLocationService(dependencies),
    ...createTermsService({ ...dependencies, termsParts }),
    ...createTermsPublishService({ ...dependencies, termsParts, profiles }),
    ...createWorkingPatternService(dependencies),
    ...createEmployeeWorkingPatternService(dependencies),
    ...createEmployeeTermsService(dependencies),
    ...createOwnWorkingWeekService(dependencies),
  };
  const actingAs = createActingAsService({
    ...dependencies,
    directory: employeeDirectory(dependencies.orm),
    readInvitedProfiles: invitedProfilesReader(dependencies.orm),
    profiles,
  });
  const permissionCheck = createPermissionCheckService({
    orm: dependencies.orm,
    logger: dependencies.logger,
    profiles,
    recordTypes,
    actingAs,
  });
  return {
    name: "employees",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: withBankAccountResolvers(
      createResolvers(
        services,
        invites,
        employeeLoaders(services, invites, actingAs, customFields, recordTypes),
        permissionCheck,
      ),
      bankAccounts,
    ),
    recordTypes: {
      employee: employeeRecordType(dependencies.orm),
      location: locationRecordType(dependencies.orm),
      terms: { ...termsRecordType(dependencies.orm), clone: services.cloneTerms },
    },
    recordExports: { "employees.csv": employeesCsvExport(services, customFields) },
    jobs: { ...invites.jobs, ...bankAccounts.jobs },
    authPlugin: invitePlugin(invites, dependencies),
    router: (resolveSecurity) =>
      express
        .Router()
        .use(inviteRateLimit(mode, dependencies.logger))
        .use(avatarRouter(services, resolveSecurity)),
    fileOperations: () => avatarFileOperations(services),
  };
}
export { prepareEmployeeSandboxImport, readEmployeeSandboxSeed } from "./db";
