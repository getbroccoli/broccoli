import { ApplicationError, type Logger, parseUuid } from "@getbroccoli/sdk";
import { addDays, type CalendarDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { Records } from "@getbroccoli/sdk/records";
import {
  employeeNotFound,
  type Employees,
  type OwnStretch,
  parseDateField,
  parsePersonChangeDate,
} from "@getbroccoli/sdk/employees";

import { timeOffPolicyRepository } from "../db";
import { type NewPolicyVersion, refuseCountsChangesMidYear, type TimeOffType } from "../domain";
import { appendOwnRulesHistory } from "./ownRulesHistory";
import { type OwnRules, readOwnRules, saveOwnRules } from "./ownRulesStore";
import { existingType, rulesChanged } from "./policyRules";
import { LAST_DATE, readPeople } from "./readPeople";
import type { TimeOffService } from "./timeOffService";
import { watchBookedTimeOff } from "./watchBookedTimeOff";

/**
 * Runs one own-rules change in the caller's transaction: checks the person, type and date, saves
 * the own stretches `apply` leaves, refuses a change of how the type counts partway through a leave year,
 * adds the history line and works the person's allowances out again. A `preview` logs no refusal.
 */
export async function changeOwnRules(
  { logger, today, timeOff, employees, records }: OwnRulesChangeDependencies,
  ctx: SecurityContext,
  tx: Tx,
  input: OwnRulesInput,
  apply: (start: ChangeStart) => Applied,
  { cancel = false, preview = false } = {},
) {
  const employeeId = parseUuid(input.employeeId);
  if (!employeeId) throw employeeNotFound();
  // Before any read, in the order bookings take them: a terms change holds employments to its
  // commit, so this waits for it and checks the terms it left, and it waits for this one in turn.
  await employees.trusted(tx).holdWrites();
  await timeOffPolicyRepository(tx).lockPolicies();
  const { timeOffType, from } = await parseChange(
    { employees, today: today() },
    tx,
    { ...input, employeeId },
    cancel,
  );
  const lane = { employeeId, timeOffTypeId: timeOffType.id };
  const { stretches, versions } = await readOwnRules(tx, lane);
  const timeline = await timelineOf(employees, tx, employeeId, timeOffType);
  const onDate = timeline.getVersionOnDate(from);
  const applied = apply({ stretches, from, onDate });
  const refuseLostBookings = await watchBookedTimeOff(employees, tx, {
    employeeIds: [employeeId],
    timeOffType,
    from,
  });
  const timeOffPolicyId = await saveOwnRules(tx, lane, versions, applied.stretches);
  await refuseCountsChangeFrom(employees, tx, { employeeId, timeOffType, from, cancel });
  if (preview) await refuseLostBookings();
  else await refuseLostBookingsLogged(logger, refuseLostBookings, { ...lane, startDate: from });
  await appendOwnRulesHistory(records, ctx, tx, { employeeId, timeOffType, from, ...applied });
  const ensured = await timeOff.ensureAllowances(ctx, tx, {
    employeeIds: [employeeId],
    // A person with only stops has no policy of their own; the type names the rules changed.
    cause: rulesChanged(timeOffPolicyId ?? timeOffType.id, from),
  });
  return {
    employeeId,
    timeOffTypeId: timeOffType.id,
    timeOffPolicyId,
    startDate: from,
    ...ensured,
  };
}

/** Which person's own rules for which type, from when. */
export interface OwnRulesInput {
  employeeId: string;
  timeOffTypeId: string;
  startDate: string;
}

/** What own-rules changes need: the people they read, the allowance engine and history. */
export interface OwnRulesChangeDependencies {
  logger: Logger;
  today: () => CalendarDate;
  timeOff: Pick<TimeOffService, "ensureAllowances">;
  employees: Employees;
  records: Records;
}

/** A change to a person's own rules for one type, and what its history line says it changed. */
export interface Applied {
  stretches: OwnStretch<OwnRules>[];
  /** The rules on the date before the change; null: the terms'. */
  before: OwnRules | null;
  after?: OwnRules | null;
  /** A planned change cancelled, so the line has no new value. */
  cancelled?: boolean;
}

/** What a change starts from: the own stretches, the date, and the rules that apply on it today. */
export interface ChangeStart {
  stretches: OwnStretch<OwnRules>[];
  from: CalendarDate;
  onDate: NewPolicyVersion | null;
}

/** Runs the booked time off check, logging a refusal with the change's ids before rethrowing it. */
async function refuseLostBookingsLogged(
  logger: Logger,
  refuseLostBookings: () => Promise<void>,
  change: { employeeId: string; timeOffTypeId: string; startDate: CalendarDate },
): Promise<void> {
  try {
    await refuseLostBookings();
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "CONFLICT") {
      logger.info(
        change,
        "Refused an own time off rules change that leaves booked time off without rules",
      );
    }
    throw error;
  }
}

/**
 * The type and date a change is for: refuses an unknown person or type, and a date before this
 * leave year or the person's start, or after they leave; a cancel names any date.
 */
async function parseChange(
  { employees, today }: { employees: Employees; today: CalendarDate },
  tx: Tx,
  input: OwnRulesInput,
  cancel: boolean,
): Promise<{ timeOffType: TimeOffType; from: CalendarDate }> {
  if ((await employees.trusted(tx).read([input.employeeId])).size === 0) {
    throw employeeNotFound();
  }
  const types = await timeOffPolicyRepository(tx).findAllTypes();
  const timeOffType = existingType(types, input.timeOffTypeId);
  if (cancel) return { timeOffType, from: parseDateField("startDate", input.startDate) };
  const periods = await employees.trusted(tx).readEmploymentPeriods([input.employeeId]);
  return {
    timeOffType,
    from: parsePersonChangeDate(input.startDate, today, periods.get(input.employeeId) ?? []),
  };
}

/**
 * Refuses, on `rules.balance` (CONFLICT for a cancel), rules that now count the type differently
 * from the day before partway through a leave year, where the person's own rules start or end.
 * Days before the person starts are not rules before.
 */
async function refuseCountsChangeFrom(
  employees: Employees,
  tx: Tx,
  {
    employeeId,
    timeOffType,
    from,
    cancel,
  }: { employeeId: string; timeOffType: TimeOffType; from: CalendarDate; cancel: boolean },
) {
  const [person] = (await readPeople(employees, tx, [employeeId])).people;
  const dayBefore = addDays(from, -1);
  const start = person!.serviceStart;
  const rows = person!
    .timelineOf(timeOffType.id)
    .getVersions(start && start > dayBefore ? start : dayBefore, LAST_DATE)
    .map(({ version, source, startDate, endDate }) => ({
      balance: version.balance,
      source,
      startDate,
      endDate,
    }));
  try {
    refuseCountsChangesMidYear(rows, (row) => row.source === "their_own" || row.startDate === from);
  } catch (error) {
    if (!cancel) throw error;
    throw new ApplicationError(
      "CONFLICT",
      "Cancelling this change would change how the type counts partway through a leave year.",
    );
  }
}

/** The person's rules for the type over time, as stored now. */
async function timelineOf(
  employees: Employees,
  tx: Tx,
  employeeId: string,
  timeOffType: TimeOffType,
) {
  const { people } = await readPeople(employees, tx, [employeeId]);
  return people[0]!.timelineOf(timeOffType.id);
}
