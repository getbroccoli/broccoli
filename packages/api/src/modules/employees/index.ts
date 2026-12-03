import { readFileSync } from "node:fs";

import { readSdl } from "@broccoli/sdk/graphql";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import express from "express";

import type { Mode } from "../../core/env";
import { createActingAsService } from "../../core/instance";
import {
  createEmployeeManagerService,
  createEmployeePermissionService,
  createEmployeeReadService,
  createEmployeeService,
  createEmployeeTermsService,
  createEmployeeWorkingPatternService,
  createLocationService,
  createOwnWorkingWeekService,
  createTermsPublishService,
  createTermsService,
  createWorkingPatternService,
  type EmployeeInviteService,
  employeeDirectory,
  employeeRecordType,
  termsRecordType,
} from "./app";
import { invitePlugin } from "./betterAuth";
import type { TermsPartPort } from "./ports";
import { createResolvers } from "./graphql";
import { avatarRouter, inviteRateLimit } from "./http";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";

// Public values.
export {
  applyAssignmentPlan,
  firstReplaced,
  createEmployeeInviteService,
  createEmployeeManagerService,
  createEmployeePermissionService,
  createEmployeeReadService,
  createEmployeeService,
  createEmployeeSetupService,
  createWorkingPatternService,
  createEmployeeTermsService,
  createEmployeeWorkingPatternService,
  createLocationService,
  createOwnWorkingWeekService,
  createTermsPublishService,
  createTermsService,
  EMPLOYEE_TRIGGERING_EVENTS,
  employeeDirectory,
  employeeNotFound,
  existingTerms,
  employeeRecordType,
  termsRecordType,
} from "./app";
export {
  createNotificationPeopleAdapter,
  createPeopleAdapter,
  createWorkingCalendarsAdapter,
} from "./adapters";
export {
  cancelOwnChange,
  cancelPlannedVersion,
  changesWithin,
  createPersonTimeline,
  earliestChangeDate,
  employeeFieldErrors,
  parseDateField,
  parseEmployeeField,
  parseTermsSetup,
  isSameOwner,
  NEW_ROW,
  ownStretchesOf,
  ownStretchOn,
  parsePersonChangeDate,
  personVersionsFrom,
  planEnd,
  planOrRefusal,
  plannedRowsReplaced,
  rowsAfterPlan,
  SETUP_START_DATE,
  withOwnStretch,
  withoutOwnStretches,
} from "./domain";

// Public types.
export type {
  EmployeeInviteService,
  EmployeeManagerService,
  EmployeePermissionService,
  EmployeeReadService,
  EmployeeService,
  EmployeeSetupService,
  ImportedEmployees,
  InviteDetails,
  EmployeeTermsService,
  EmployeeWorkingPatternService,
  LocationService,
  OwnWorkingWeekService,
  TermsMovePreview,
  TermsOverview,
} from "./app";
export type { PartReach, TermsPartPort, TermsPartPublish } from "./ports";
export type {
  Employee,
  EmployeeOrder,
  EmployeeOrderField,
  NewEmployee,
  NewEmployeeInput,
  Assignment,
  AssignmentOwner,
  AssignmentPlan,
  OwnStretch,
  PersonTimeline,
  PersonVersion,
  VersionStatus,
  TermsMembership,
  TermsSetup,
  WeekdayMinutes,
  WorkingWeek,
} from "./domain";

/**
 * The people who work for the company: create, change, remove and list them, keep their history,
 * serve their avatars, and invite them to sign in.
 */
export function employeesModule({
  mode,
  invites,
  termsParts,
  ...dependencies
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  mode: Mode;
  /** Built by startup, which setup's last step shares. */
  invites: EmployeeInviteService;
  /** What other modules keep on terms, such as time off rules: locked, copied and published with them. */
  termsParts: readonly TermsPartPort[];
}): BuiltInModuleManifest {
  const services = {
    ...createEmployeeService(dependencies),
    ...createEmployeeReadService(dependencies),
    ...createEmployeeManagerService(dependencies),
    ...createEmployeePermissionService(dependencies),
    ...createLocationService(dependencies),
    ...createTermsService({ ...dependencies, termsParts }),
    ...createTermsPublishService({ ...dependencies, termsParts }),
    ...createWorkingPatternService(dependencies),
    ...createEmployeeWorkingPatternService(dependencies),
    ...createEmployeeTermsService(dependencies),
    ...createOwnWorkingWeekService(dependencies),
  };
  const actingAs = createActingAsService({
    ...dependencies,
    directory: employeeDirectory(dependencies.orm),
  });
  return {
    name: "employees",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(services, invites, actingAs),
    recordTypes: {
      employee: employeeRecordType(dependencies.orm),
      terms: { ...termsRecordType(dependencies.orm), clone: services.cloneTerms },
    },
    jobs: invites.jobs,
    authPlugin: invitePlugin(invites, dependencies),
    router: (resolveSecurity) =>
      express
        .Router()
        .use(inviteRateLimit(mode, dependencies.logger))
        .use(avatarRouter(services, resolveSecurity)),
  };
}
