import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type {
  PermissionProfile,
  ProfileDefinitions,
  SecurityContext,
} from "@getbroccoli/sdk/security";
import type { BankHolidayCalendar } from "@getbroccoli/sdk/bankHolidays";
import {
  type Employee,
  parseLocationName,
  STANDARD_WEEKS,
  type StandardWorkingWeek,
  type TermsSetup,
  type SetUpTerms,
} from "@getbroccoli/sdk/employees";
import type { HistoryAppend } from "@getbroccoli/sdk/records";

import { createOwnerService } from "../../../core/instance";
import type { SamplePerson } from "../../../core/sandboxes";
import { createRecordHistoryService } from "../../../core/records";
import { permissionProfilesRepository } from "../../../core/security";
import type { RasterImage } from "../../../utils";
import { holidayCalendarName, parseHolidayCalendar } from "../../holidays";
import {
  departmentRepository,
  employeeRepository,
  employmentRepository,
  findSandboxSampleUserId,
  locationRepository,
  termsRepository,
  workingPatternRepository,
} from "../db";
import { type NewEmployeeInput, parseNewEmployee, parseImportedEmployee } from "../domain";
import { giveDemoProfiles as giveDemoProfilesToPeople } from "./giveDemoProfiles";
import { setNewEmployeeManagers } from "./employeeManagerService";
import { changeWeek, giveWeek, resetDefaultPattern } from "./termsWeekSetup";
import { recordCreatedEmployees } from "./recordCreatedEmployees";

const owners = createOwnerService();
const recordHistory = createRecordHistoryService();

/** What adding imported employees did. */
export interface ImportedEmployees {
  created: number;
  /** Inputs that do not make an employee, such as one without a last name. */
  incomplete: number;
  /** Inputs whose email an employee already has; among inputs with one email, the first wins. */
  emailTaken: number;
}

/**
 * An employee an import proposes, with the stored photo it brings as its avatar, the email of
 * their manager among the same inputs, the name of their location and, for the owner's own
 * person, the owner's user.
 */
export type ImportedEmployeeInput = NewEmployeeInput & {
  avatarFileId?: string;
  managerEmail?: string | null;
  /** Matched to a location by name ignoring case, or a new location. */
  locationName?: string | null;
  userId?: string;
};

/** A demo employee, their avatar, the email of their manager among the demo employees and their location's name. */
export interface DemoEmployee {
  employee: NewEmployeeInput;
  avatar: RasterImage;
  managerEmail?: string | null;
  locationName?: string | null;
  /** The workspace's owner signs in as this person, when there is an owner yet. */
  isOwner?: boolean;
}

/** The employees setup adds, keeps or clears in bulk, joining the caller's `db` or `tx`. */
export interface EmployeeSetupService {
  /**
   * Adds employees proposed by an import, with `cause` on their creation lines; skips the ones
   * that do not parse or whose email is taken. Puts each in the location its name matches, adding
   * the locations no one has yet. Returns the counts and each new employee's id by email.
   */
  createImportedEmployees: (
    ctx: SecurityContext,
    tx: Tx,
    inputs: readonly ImportedEmployeeInput[],
    cause: HistoryAppend["cause"],
  ) => Promise<ImportedEmployees & { idsByEmail: ReadonlyMap<string, string> }>;
  /**
   * Adds the demo employees with their avatars to an instance without employees, with `cause`
   * on their creation lines, links an existing owner to the one marked `isOwner`, and returns
   * their ids by email; otherwise does nothing and returns null.
   */
  createDemoEmployees: (
    ctx: SecurityContext,
    tx: Tx,
    demoEmployees: readonly DemoEmployee[],
    cause: HistoryAppend["cause"],
  ) => Promise<ReadonlyMap<string, string> | null>;
  /**
   * Gives every demo employee without a user a credentialless one, so a sandbox can sign in as
   * any demo person, and returns the people their new users sign in as; `emailOf` makes each
   * user's address from its id.
   */
  linkDemoPeopleToUsers: (
    ctx: SecurityContext,
    tx: Tx,
    emailOf: (userId: string) => string,
  ) => Promise<{ id: string; email: string | null }[]>;
  /**
   * Gives the named profiles to the demo people among these grants who have a user, skipping every
   * other grant, and records each change in the person's history in `tx`.
   */
  giveDemoProfiles: (
    ctx: SecurityContext,
    tx: Tx,
    grants: readonly { employeeId: string; profile: PermissionProfile }[],
    definitions: ProfileDefinitions,
  ) => Promise<void>;
  /** Resolves a credentialless demo person's name in the sandbox's own transaction. */
  findSandboxSampleUserId: (ctx: SecurityContext, tx: Tx, name: string) => Promise<SamplePerson>;
  /** Whether the instance holds demo employees, such as when setup leaves the demo. */
  hasDemoEmployees: (ctx: SecurityContext, db: Orm | Tx) => Promise<boolean>;
  /** The emails among these that an employee already has, so an import adds no one with them. */
  findTakenEmails: (
    ctx: SecurityContext,
    db: Orm | Tx,
    emails: readonly string[],
  ) => Promise<Set<string>>;
  /** Employees with stored avatars, so cleanup can preserve the files they use. */
  findEmployeesWithAvatars: (ctx: SecurityContext, db: Orm | Tx) => Promise<Employee[]>;
  /**
   * Deletes every employee, all their history, every custom permission profile, every location and
   * every department when setup or the demo goes back to its start, keeping the owner's account:
   * what was there leaves no trace, unlike an ordinary removal.
   */
  deleteAllEmployees: (ctx: SecurityContext, tx: Tx) => Promise<void>;
  /**
   * Gives each holiday calendar's entry terms on its working week, joining `tx`: the default calendar's are
   * the default terms, renamed after it, the others are created; creates missing named locations and points each at
   * its calendar's terms, ready for new employees to join. Returns the terms ids, and their people,
   * in the order of `input.terms`.
   */
  setUpTerms: (ctx: SecurityContext, tx: Tx, input: TermsSetup) => Promise<SetUpTerms>;
}

export function createEmployeeSetupService(): EmployeeSetupService {
  return {
    async createImportedEmployees(ctx, tx, inputs, cause) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      const managerEmails = new Map<string, string>();
      const parsed = inputs.flatMap(
        ({ avatarFileId, managerEmail, locationName, userId, ...input }) => {
          const employee = parseImportedEmployee(input);
          if (employee && managerEmail) {
            managerEmails.set(employee.email, managerEmail);
          }
          return employee
            ? [
                {
                  employee: {
                    ...employee,
                    avatarFileId: avatarFileId ?? null,
                    userId: userId ?? null,
                  },
                  locationName,
                },
              ]
            : [];
        },
      );
      const newEmployees = await placeInLocations(ctx, tx, cause, parsed);
      const created = await employeeRepository(tx).insertSkippingTakenEmails(newEmployees);
      const managers = await setNewEmployeeManagers(tx, created, managerEmails);
      await recordCreatedEmployees(ctx, tx, created, cause, managers);
      return {
        created: created.length,
        incomplete: inputs.length - newEmployees.length,
        emailTaken: newEmployees.length - created.length,
        idsByEmail: idsByEmailOf(created),
      };
    },
    async createDemoEmployees(ctx, tx, demoEmployees, cause) {
      ctx.require("MANAGE_WORKSPACE");
      if (await employeeRepository(tx).hasAny()) {
        return null;
      }
      const placed = await placeInLocations(
        ctx,
        tx,
        cause,
        demoEmployees.map(({ employee, locationName }) => ({
          employee: parseNewEmployee(employee),
          locationName,
        })),
      );
      const employees = await employeeRepository(tx).insertDemo(
        placed.map((employee, index) => ({ employee, avatar: demoEmployees[index]!.avatar })),
      );
      const managerEmails = new Map(
        demoEmployees.flatMap(({ employee, managerEmail }) =>
          employee.email && managerEmail ? [[employee.email, managerEmail] as const] : [],
        ),
      );
      const managers = await setNewEmployeeManagers(tx, employees, managerEmails);
      await recordCreatedEmployees(ctx, tx, employees, cause, managers);
      const idsByEmail = idsByEmailOf(employees);
      await linkOwnerToDemoPerson(tx, demoEmployees, idsByEmail);
      return idsByEmail;
    },
    async linkDemoPeopleToUsers(ctx, tx, emailOf) {
      ctx.requireSystem();
      return employeeRepository(tx).linkNewUsersToDemo(emailOf);
    },
    giveDemoProfiles: giveDemoProfilesToPeople,
    async findSandboxSampleUserId(ctx, tx, name) {
      ctx.requireSystem();
      return findSandboxSampleUserId(tx, name, (await owners.readOwner(tx))?.userId ?? null);
    },
    hasDemoEmployees(ctx, db) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      return employeeRepository(db).hasDemo();
    },
    async findTakenEmails(ctx, db, emails) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      return new Set(await employeeRepository(db).findTakenEmails(emails));
    },
    findEmployeesWithAvatars(ctx, db) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      return employeeRepository(db).findWithAvatars();
    },
    async deleteAllEmployees(ctx, tx) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      // Before the employees table, in the order a manager change takes them, so the two cannot deadlock.
      await employmentRepository(tx).lockForWrites();
      // The owner keeps their user, so they stay signed in.
      const owner = await owners.readOwner(tx);
      await employeeRepository(tx).deleteAll(owner?.userId ?? null);
      // After the delete, which waits for any update holding an employee row, so its line goes too.
      await recordHistory.purge(tx, "employee");
      await recordHistory.purge(tx, "working_pattern");
      await recordHistory.purge(tx, "terms");
      await departmentRepository(tx).deleteAll();
      await recordHistory.purge(tx, "department");
      await locationRepository(tx).deleteAll();
      await recordHistory.purge(tx, "location");
      await permissionProfilesRepository(tx).lockForWrites();
      await permissionProfilesRepository(tx).deleteAll();
      // After the profiles delete, which waits for a profile write, so its line goes too.
      await recordHistory.purge(tx, "permission_profile");
      await termsRepository(tx).resetToDefault();
      await resetDefaultPattern(tx);
    },
    async setUpTerms(ctx, tx, input) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      input.terms.forEach(({ bankHolidayCalendar }) => parseHolidayCalendar(bankHolidayCalendar));
      await workingPatternRepository(tx).lockForWrites();
      const terms = termsRepository(tx);
      const defaultTermsId = await terms.findDefaultTermsId();
      // Before any new terms, so "England and Wales" is free when another calendar is the default.
      await terms.rename(defaultTermsId, holidayCalendarName(input.defaultBankHolidayCalendar));
      const setUp: { termsId: string; patternId: string | null }[] = [];
      for (const { bankHolidayCalendar, workingWeek } of input.terms) {
        const isDefault = bankHolidayCalendar === input.defaultBankHolidayCalendar;
        setUp.push(
          await termsOnWeek(
            tx,
            isDefault ? defaultTermsId : null,
            bankHolidayCalendar,
            workingWeek,
          ),
        );
      }
      const termsIds = setUp.map(({ termsId }) => termsId);
      const termsIdOf = (calendar: BankHolidayCalendar) =>
        termsIds[input.terms.findIndex((entry) => entry.bankHolidayCalendar === calendar)]!;
      const locations = locationRepository(tx);
      // Only during setup, before anyone else has a tab open, so its new locations need no history.
      await locations.findOrCreate(input.locationTerms.map(({ locationName }) => locationName));
      await locations.setDefaultTerms(
        input.locationTerms.map(({ locationName, bankHolidayCalendar }) => ({
          locationName,
          termsId: termsIdOf(bankHolidayCalendar),
        })),
      );
      await recordTermsSetUp(ctx, tx, termsIds);
      const members = await terms.findMemberIds(termsIds);
      return {
        termsIds,
        memberIds: termsIds.map((termsId) => members.get(termsId) ?? []),
        createdPatternIds: setUp.flatMap(({ patternId }) => patternId ?? []),
      };
    },
  };
}

function idsByEmailOf(people: readonly Employee[]): ReadonlyMap<string, string> {
  return new Map(people.flatMap(({ id, email }) => (email ? [[email, id] as const] : [])));
}

/** Links the workspace's owner, if there is one yet, to the demo person marked as them. */
async function linkOwnerToDemoPerson(
  tx: Tx,
  demoEmployees: readonly DemoEmployee[],
  idsByEmail: ReadonlyMap<string, string>,
): Promise<void> {
  const ownerPerson = demoEmployees.find(({ isOwner }) => isOwner);
  const owner = ownerPerson && (await owners.readOwner(tx));
  if (!ownerPerson || !owner) return;
  const { email } = parseNewEmployee(ownerPerson.employee);
  await employeeRepository(tx).linkUser(idsByEmail.get(email!)!, owner.userId);
}

/**
 * Terms named after `calendar`, on `week` and its public holidays: the default terms, when `defaultTermsId` is
 * given, keep their own pattern, on a new version unless they work the week already; otherwise new
 * terms get a new pattern. Returns the pattern it created, if any.
 */
async function termsOnWeek(
  tx: Tx,
  defaultTermsId: string | null,
  calendar: BankHolidayCalendar,
  week: StandardWorkingWeek,
): Promise<{ termsId: string; patternId: string | null }> {
  const patternWeek = { ...STANDARD_WEEKS[week], bankHolidayCalendar: calendar };
  if (defaultTermsId) {
    await changeWeek(tx, defaultTermsId, patternWeek);
    return { termsId: defaultTermsId, patternId: null };
  }
  const termsId = await termsRepository(tx).insert(holidayCalendarName(calendar));
  return { termsId, patternId: await giveWeek(tx, termsId, patternWeek) };
}

/** One "set up" history line per terms, naming them. */
async function recordTermsSetUp(ctx: SecurityContext, tx: Tx, termsIds: string[]): Promise<void> {
  const names = await termsRepository(tx).findNames(termsIds);
  await recordHistory.append(ctx, tx, {
    recordType: "terms",
    operation: "CREATED",
    cause: { kind: "TIME_OFF_TURNED_ON" },
    records: termsIds.map((termsId) => ({
      recordId: termsId,
      changes: [{ field: "name", oldValue: null, newValue: names.get(termsId)! }],
    })),
  });
}

/**
 * Each employee with the id of the location its name matches, adding the locations no one has yet
 * with their history, so open tabs learn of them.
 */
async function placeInLocations<T extends object>(
  ctx: SecurityContext,
  tx: Tx,
  cause: HistoryAppend["cause"],
  employees: readonly { employee: T; locationName?: string | null }[],
): Promise<(T & { locationId: string | null })[]> {
  // A blank name is no location; any other must pass the location rules, as review checked.
  const names = employees.map(({ locationName }) =>
    locationName?.trim() ? parseLocationName(locationName) : null,
  );
  const { byName, created } = await locationRepository(tx).findOrCreate(
    names.filter((name) => name !== null),
  );
  await recordHistory.append(ctx, tx, {
    recordType: "location",
    operation: "CREATED",
    cause,
    records: created.map(({ id, name }) => ({
      recordId: id,
      changes: [{ field: "name", oldValue: null, newValue: name }],
    })),
  });
  return employees.map(({ employee }, index) => ({
    ...employee,
    locationId: names[index] ? byName.get(names[index])!.id : null,
  }));
}
