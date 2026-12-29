import DataLoader from "dataloader";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";
import type { PermissionProfile, SecurityContext } from "@getbroccoli/sdk/security";
import type { Employee } from "@getbroccoli/sdk/employees";
import {
  parseRecordType,
  type HistoryLine,
  type RecordTypeRegistry,
  type WriteMode,
} from "@getbroccoli/sdk/records";

import type { CustomFieldReading, CustomFields } from "../../../core/customFields";
import { perRequest } from "../../../core/graphql";
import type { ActingAsService } from "../../../core/instance";
import { createWriteModeService, permissionObjectOf, registrationOf } from "../../../core/records";
import type {
  DepartmentService,
  DepartmentWithPeopleCount,
  EmployeeInviteService,
  EmployeeManagerService,
  EmployeePermissionService,
  EmployeeReadService,
  EmployeeWorkingPatternService,
  EmploymentTerms,
  LocationService,
  LocationWithPeopleCount,
  PermissionTest,
  TermsOverview,
  TermsService,
} from "../app";
import type { SignInStatus } from "../domain";

/** One request's loaders for employee data. */
export interface EmployeeLoaders {
  /** An employee's manager today, or null without one. */
  manager: DataLoader<string, Employee | null>;
  /** An employee's start date: the start of their first employment. */
  startDate: DataLoader<string, CalendarDate | null>;
  /** The end of an employee's latest employment; null without one or when the caller may not see it. */
  endDate: DataLoader<string, CalendarDate | null>;
  /** The profiles of the user who signs in as an employee, or null without one. */
  permissionProfiles: DataLoader<string, PermissionProfile[] | null>;
  /** The newest history line that gave a profile to an employee, or null without one. */
  profileGiven: DataLoader<ProfileGivenKey, HistoryLine | null, string>;
  /** What a person's profiles let them reach, or null for a caller who may not test permissions. */
  permissionTest: DataLoader<string, PermissionTest | null>;
  /** Whether a person can sign in, and their invite. */
  signInStatus: DataLoader<string, SignInStatus | null>;
  /** Whether the caller may act as an employee now. */
  actable: DataLoader<string, boolean>;
  /** A location by id; every location is read once per request, since a company has few. */
  location: DataLoader<string, LocationWithPeopleCount | null>;
  /** A department by id; every department is read once per request, since a company has few. */
  department: DataLoader<string, DepartmentWithPeopleCount | null>;
  /** Every department, read once per request and shared with `department`. */
  departments: DataLoader<string, DepartmentWithPeopleCount[]>;
  /**
   * A set of terms by id, or the default terms by `DEFAULT_TERMS`; every set is read once per
   * request, since a company has few. Admins only.
   */
  terms: DataLoader<string, TermsOverview | null>;
  /** A person's terms and working week, or null for a caller who may not read them. */
  employmentTerms: DataLoader<string, EmploymentTerms | null>;
  /** An employee by id, with the caller's access, or null; for the people a task names. */
  employee: DataLoader<string, Employee | null>;
  /** An employee's custom fields the caller may read, with their values. */
  fields: DataLoader<string, CustomFieldReading[]>;
  /** How the caller may create a record of a type about an employee; one read per type. */
  createMode: DataLoader<CreateKey, WriteMode, string>;
}

/** The module's services the loaders read through. */
type LoadedServices = EmployeeReadService &
  EmployeeManagerService &
  EmployeePermissionService &
  DepartmentService &
  LocationService &
  TermsService &
  EmployeeWorkingPatternService;

const writeModes = createWriteModeService();

/** The `terms` loader's key for the default terms, which a location without terms starts people on. */
export const DEFAULT_TERMS = "default";

/** The `departments` loader's only key: a request reads every department at most once. */
export const ALL_DEPARTMENTS = "all";

/** One request's loaders: related data in one query per list, not one per item. Create once, in `createResolvers`. */
export function employeeLoaders(
  services: LoadedServices,
  invites: EmployeeInviteService,
  actingAs: ActingAsService,
  customFields: CustomFields,
  recordTypes: () => RecordTypeRegistry,
): (context: GraphqlContext) => EmployeeLoaders {
  return perRequest((context) => ({
    fields: fieldsLoader(customFields, context.getActor()),
    employee: new DataLoader<string, Employee | null>(async (employeeIds) => {
      const found = await services.readEmployees(context.getActor(), employeeIds);
      return employeeIds.map((id) => found.get(id) ?? null);
    }),
    manager: new DataLoader<string, Employee | null>(async (employeeIds) => {
      const managers = await services.readManagers(context.getActor(), employeeIds);
      return employeeIds.map((id) => managers.get(id) ?? null);
    }),
    ...employmentDateLoaders(services, context.getActor()),
    permissionProfiles: permissionProfilesLoader(services, context.getActor()),
    profileGiven: profileGivenLoader(services, context.getActor()),
    permissionTest: permissionTestLoader(services, context.getActor()),
    signInStatus: new DataLoader<string, SignInStatus | null>(async (employeeIds) => {
      const statuses = await invites.readStatuses(context.getActor(), employeeIds);
      return employeeIds.map((id) => statuses.get(id) ?? null);
    }),
    actable: actableLoader(actingAs, context.getActor()),
    location: new DataLoader<string, LocationWithPeopleCount | null>(async (locationIds) => {
      const locations = await services.listLocations(context.getActor());
      return locationIds.map((id) => locations.find((location) => location.id === id) ?? null);
    }),
    ...departmentLoaders(services, context.getActor()),
    terms: new DataLoader<string, TermsOverview | null>(async (keys) => {
      const allTerms = await services.listTerms(context.getActor());
      return keys.map(
        (key) =>
          allTerms.find((terms) => (key === DEFAULT_TERMS ? terms.isDefault : terms.id === key)) ??
          null,
      );
    }),
    employmentTerms: new DataLoader<string, EmploymentTerms | null>(async (employeeIds) => {
      const read = await services.readEmploymentTerms(context.getActor(), { employeeIds });
      return employeeIds.map((id) => read.get(id) ?? null);
    }),
    createMode: createModeLoader(context.getActor(), recordTypes()),
  }));
}

/** `fields`: the custom fields of every employee a request asks about, in one read. */
function fieldsLoader(
  customFields: CustomFields,
  ctx: SecurityContext,
): DataLoader<string, CustomFieldReading[]> {
  return new DataLoader(async (employeeIds) => {
    const read = await customFields.readValues(ctx, "employee", employeeIds);
    return employeeIds.map((id) => read.get(id) ?? []);
  });
}

/** `startDate` and `endDate`: every listed person's date in one read each. */
function employmentDateLoaders(services: LoadedServices, ctx: SecurityContext) {
  return {
    startDate: new DataLoader<string, CalendarDate | null>(async (employeeIds) => {
      const startDates = await services.readStartDates(ctx, employeeIds);
      return employeeIds.map((id) => startDates.get(id) ?? null);
    }),
    endDate: new DataLoader<string, CalendarDate | null>(async (employeeIds) => {
      const endDates = await services.readEndDates(ctx, employeeIds);
      return employeeIds.map((id) => endDates.get(id) ?? null);
    }),
  };
}

/** `actable`: whom the caller may act as, in one read for every employee a request asks about. */
function actableLoader(
  actingAs: ActingAsService,
  ctx: SecurityContext,
): DataLoader<string, boolean> {
  return new DataLoader(async (employeeIds) => {
    const actable = await actingAs.actableEmployees(ctx, employeeIds);
    return employeeIds.map((id) => actable.has(id));
  });
}

/** `permissionProfiles`: every listed person's profiles in one read. */
function permissionProfilesLoader(
  services: EmployeePermissionService,
  ctx: SecurityContext,
): DataLoader<string, PermissionProfile[] | null> {
  return new DataLoader(async (employeeIds) => {
    const profiles = await services.readPermissionProfiles(ctx, employeeIds);
    return employeeIds.map((id) => profiles.get(id) ?? null);
  });
}

/** `permissionTest`: every listed person's permission test in one read. */
function permissionTestLoader(
  services: EmployeePermissionService,
  ctx: SecurityContext,
): DataLoader<string, PermissionTest | null> {
  return new DataLoader(async (employeeIds) => {
    const tests = await services.readPermissionTest(ctx, employeeIds);
    return employeeIds.map((id) => tests.get(id) ?? null);
  });
}

/** `profileGiven`: one givings read per profile, however many people a list holds. */
function profileGivenLoader(
  services: EmployeePermissionService,
  ctx: SecurityContext,
): DataLoader<ProfileGivenKey, HistoryLine | null, string> {
  return new DataLoader(
    async (keys) => {
      const givings = new Map<string, HistoryLine>();
      for (const [profile, group] of Map.groupBy(keys, (key) => key.profile)) {
        const read = await services.readProfileGivings(
          ctx,
          profile,
          group.map(({ employeeId }) => employeeId),
        );
        for (const [employeeId, line] of read) {
          givings.set(profileGivenKey({ profile, employeeId }), line);
        }
      }
      return keys.map((key) => givings.get(profileGivenKey(key)) ?? null);
    },
    { cacheKeyFn: profileGivenKey },
  );
}

/** `department` and `departments`: every department in one read, and a department by id from it. */
function departmentLoaders(
  services: DepartmentService,
  ctx: SecurityContext,
): Pick<EmployeeLoaders, "department" | "departments"> {
  const departments = new DataLoader<string, DepartmentWithPeopleCount[]>(async (keys) => {
    const all = await services.listDepartments(ctx);
    return keys.map(() => all);
  });
  return {
    departments,
    department: new DataLoader(async (departmentIds) => {
      const all = await departments.load(ALL_DEPARTMENTS);
      return departmentIds.map((id) => all.find((department) => department.id === id) ?? null);
    }),
  };
}

/** `createMode`: one write-modes read per record type, however many people a list holds. */
function createModeLoader(
  ctx: SecurityContext,
  recordTypes: RecordTypeRegistry,
): DataLoader<CreateKey, WriteMode, string> {
  return new DataLoader(
    async (keys) => {
      const modes = new Map<string, WriteMode>();
      for (const [recordType, group] of Map.groupBy(keys, (key) => key.recordType)) {
        const employeeIds = group.map((key) => key.employeeId);
        // A record type this build does not register has nothing to create, whatever the grants say.
        const parsed = parseRecordType(recordType);
        const registration = parsed && registrationOf(recordTypes, parsed);
        if (!registration) continue;
        const object = permissionObjectOf(parsed, registration);
        const found = await writeModes.writeModes(ctx, object, "create", employeeIds);
        for (const [employeeId, mode] of found) modes.set(keyOf({ recordType, employeeId }), mode);
      }
      // A record type no id names has nothing to create.
      return keys.map((key) => modes.get(keyOf(key)) ?? "refused");
    },
    { cacheKeyFn: keyOf },
  );
}

/** A person and a record type to create about them. */
type CreateKey = { recordType: string; employeeId: string };

const keyOf = ({ recordType, employeeId }: CreateKey) => `${recordType}:${employeeId}`;

/** A person and a permission profile whose newest giving the caller asks about. */
type ProfileGivenKey = { profile: string; employeeId: string };

const profileGivenKey = ({ profile, employeeId }: ProfileGivenKey) => `${profile}:${employeeId}`;
