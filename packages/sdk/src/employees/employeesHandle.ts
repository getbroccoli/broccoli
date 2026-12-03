import type { CalendarDate } from "../dates";
import type { Connection, PageArgs, Tx } from "../db";
import type { SecurityContext } from "../security";
import type { Employee, EmploymentPeriod } from "./employee";
import type { TermsSetup } from "./termsSetup";
import type { WorkingWeek } from "./workingPattern";
import type { TermsMembership } from "./workingPatternTimeline";

/** Other modules read, set up and lock employees through this: checked by default, trusted by name. */
export interface Employees {
  /** Each employee among `employeeIds` the caller may read, by id; missing and unreadable ids are left out. */
  read(ctx: SecurityContext, employeeIds: readonly string[]): Promise<Map<string, Employee>>;
  /** One page of the employees the caller may read, by name. */
  list(ctx: SecurityContext, args: PageArgs): Promise<Connection<Employee>>;
  /**
   * Sets up each nation's terms on its working week in the caller's transaction; refuses a caller
   * without setup access to manage the workspace.
   */
  setUpTerms(ctx: SecurityContext, tx: Tx, setup: TermsSetup): Promise<SetUpTerms>;
  /** Runs as the system in `tx` and sees every employee: for jobs, events and locks, never a person's own call. */
  trusted(tx: Tx): TrustedEmployees;
}

/** What `Employees.trusted(tx)` offers: every employee, in the caller's transaction. */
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
  /** The employees on each of these terms on any date, by terms id; ids that name no terms are left out. */
  readTermsMemberIds(termsIds: readonly string[]): Promise<Map<string, string[]>>;
  /** Each employee's working weeks from `from` to `until`, by id: a new one wherever minutes or calendar change. */
  readWorkingWeeks(input: {
    employeeIds: readonly string[];
    from: CalendarDate;
    until: CalendarDate;
  }): Promise<Map<string, WorkingWeek[]>>;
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
