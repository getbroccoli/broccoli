import type { CalendarDate } from "../dates";
import type { Connection, PageArgs, Tx } from "../db";
import type { PermissionObject, RecordAction, SecurityContext } from "../security";
import type { Employee, EmploymentPeriod } from "./employee";
import type { Location } from "./locationName";
import type { TermsSetup } from "./termsSetup";
import type { WorkingWeek } from "./workingPattern";
import type { TermsMembership } from "./workingPatternTimeline";

/** What `Employees.list` pages: its arguments, and optionally only the people whose name or email matches. */
export interface EmployeePageArgs extends PageArgs {
  /** The full name or email contains it, ignoring case; `%` and `_` match literally. */
  search?: string | null;
}

/** Other modules read, set up and lock employees through this: checked by default, trusted by name. */
export interface Employees {
  /** Each employee among `employeeIds` the caller may read, by lowercase id; missing and unreadable ids are left out. */
  read(ctx: SecurityContext, employeeIds: readonly string[]): Promise<Map<string, Employee>>;
  /** One page of the employees the caller may read, by name, optionally only those matching `search`. */
  list(ctx: SecurityContext, args: EmployeePageArgs): Promise<Connection<Employee>>;
  /** Each company location among `locationIds`, by id, when the caller may read people; missing ids are left out. */
  readLocations(
    ctx: SecurityContext,
    locationIds: readonly string[],
  ): Promise<Map<string, Location>>;
  /**
   * Each readable employee's leaving day, the end of their latest employment, past or future, by the
   * id asked for; employees not leaving, unreadable or missing are left out.
   */
  readLeavingDates(
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ): Promise<Map<string, CalendarDate>>;
  /**
   * The people among `employeeIds` whose end date the caller may see: the caller, everyone who
   * reports up to them and anyone whose end date they may change. Ask before showing something that
   * tells of a date still to come.
   */
  withReadableEndDate(
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ): Promise<ReadonlySet<string>>;
  /**
   * Sets up each holiday calendar's terms on its working week in the caller's transaction; refuses a caller
   * without setup access to manage the workspace.
   */
  setUpTerms(ctx: SecurityContext, tx: Tx, setup: TermsSetup): Promise<SetUpTerms>;
  /** Runs as the system in `tx`, past the caller's scope: never from GraphQL resolvers, MCP tools or agent tools. */
  trusted(tx: Tx): TrustedEmployees;
}

/** What `Employees.trusted(tx)` offers: every employee, in the caller's transaction, by stored lowercase ids. */
export interface TrustedEmployees {
  /** Each existing employee among `employeeIds`, by id. */
  read(employeeIds: readonly string[]): Promise<Map<string, Employee>>;
  /** Each employee's employments, oldest first, by id. */
  readEmploymentPeriods(employeeIds: readonly string[]): Promise<Map<string, EmploymentPeriod[]>>;
  /** Each employee's terms over time, by id; with `move`, as they would be after it. */
  readTermsMemberships(
    employeeIds: readonly string[],
    move?: TermsMovePreview,
  ): Promise<Map<string, TermsMembership[]>>;
  /** Everyone with a past, current or future membership of each of these terms, by terms id; ids that name no terms are left out. */
  readTermsMemberIds(termsIds: readonly string[]): Promise<Map<string, string[]>>;
  /** Each employee's working weeks from `from` to `until`, by id: a new one wherever minutes or calendar change; with `move`, as they would be after it. */
  readWorkingWeeks(input: {
    employeeIds: readonly string[];
    from: CalendarDate;
    until: CalendarDate;
    move?: TermsMovePreview;
  }): Promise<Map<string, WorkingWeek[]>>;
  /**
   * For each employee, the people whose permissions let them do `action` to that employee's
   * records of `object`, by name: only people who can sign in and have not left. Their own
   * records count, so leave the employee out to ask who else may.
   */
  readWhoMay(question: {
    object: PermissionObject;
    action: RecordAction;
    employeeIds: readonly string[];
  }): Promise<Map<string, Employee[]>>;
  /**
   * Locks the existing employees in id order until the transaction ends and returns their ids, so
   * work on them and employee changes take turns; missing ones are left out.
   */
  lock(employeeIds: readonly string[]): Promise<string[]>;
  /**
   * Holds back employee writes and deletes, not reads, until the transaction ends. Take it before
   * any other lock, as those writes take theirs first.
   */
  holdWrites(): Promise<void>;
}

/** A move to look at before saving it: the terms (null for none) and the date asked. */
export interface TermsMovePreview {
  termsId: string | null;
  startDate: CalendarDate;
}

/** What setting up terms did. */
export interface SetUpTerms {
  termsIds: string[];
  /** The employees on each terms afterwards, in the order of `termsIds`. */
  memberIds: string[][];
  createdPatternIds: string[];
}
