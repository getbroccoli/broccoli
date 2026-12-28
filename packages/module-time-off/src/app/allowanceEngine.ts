import { addYears, type CalendarDate, isWithin } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { BankHolidays } from "@getbroccoli/sdk/bankHolidays";
import type { Employees, TermsMovePreview } from "@getbroccoli/sdk/employees";

import {
  type Allowance,
  allowanceRepository,
  type BookedDay,
  timeOffPolicyRepository,
  timeOffRepository,
} from "../db";
import { carryDaysOver } from "./carriedDays";
import { readBankHolidaysOf } from "./readBankHolidaysOf";
import { currentDayOf, datedPolicies, type Person, readPeople } from "./readPeople";
import {
  type AllowanceCause,
  type AllowanceInputs,
  type BookedDayLine,
  calculateAllowance,
  chargedDays,
  costOn,
  leaveYearContaining,
  ledgerDifference,
  type NewLedgerLine,
  type TimeOffPolicy,
} from "../domain";

/** Whose allowances to ensure, and why. */
export interface EnsureAllowancesInput {
  employeeIds: readonly string[];
  cause: AllowanceCause;
  /** A day of a later leave year whose allowance is needed already. */
  alsoFor?: CalendarDate;
  /** Calculates as if after a move to other terms; for a preview that is rolled back only. */
  move?: TermsMovePreview;
}

/** What one run of the engine wrote. */
export interface EnsuredAllowances {
  allowancesCreated: number;
  linesAppended: number;
}

export interface AllowanceEngineDependencies {
  employees: Employees;
  bankHolidays: BankHolidays;
  /** The engine's date: leave years that ended before it are never recalculated. */
  today: () => CalendarDate;
}

/**
 * Creates each employee's allowance for the leave year they are in, or start in, and brings every
 * allowance whose leave year has not ended to its target by appending the difference. `alsoFor`
 * creates the allowance for that date's leave year too.
 */
export async function ensureAllowancesOf(
  dependencies: AllowanceEngineDependencies,
  tx: Tx,
  { employeeIds, cause, alsoFor, move }: EnsureAllowancesInput,
): Promise<EnsuredAllowances> {
  // Policies before people, as reset and turn-on lock them: rules must not change or go, as
  // deleting a type does, between reading them and writing lines.
  await timeOffPolicyRepository(tx).sharePolicies();
  const ids = await dependencies.employees.trusted(tx).lock(employeeIds);
  if (ids.length === 0) {
    return { allowancesCreated: 0, linesAppended: 0 };
  }
  const allowances = allowanceRepository(tx);
  const { people, policies } = await readPeople(dependencies.employees, tx, ids, { move });
  const today = dependencies.today();
  // A year back reaches the start of every leave year that has not ended.
  const bookedDays = Map.groupBy(
    await timeOffRepository(tx).findBookedDays({ employeeIds: ids, from: addYears(today, -1) }),
    ({ employeeId, timeOffTypeId }) => `${employeeId}:${timeOffTypeId}`,
  );
  const needed = alsoFor ? [today, alsoFor] : [today];
  const created = await allowances.insert(missingAllowances(people, policies, needed, bookedDays));
  const open = [
    ...people.flatMap(({ allowances: own }) =>
      own.filter(({ leaveYearEnd }) => leaveYearEnd >= today),
    ),
    ...created,
  ];
  const lines = await differenceLines(dependencies, tx, { people, open, cause, bookedDays, move });
  return { allowancesCreated: created.length, linesAppended: await allowances.insertLines(lines) };
}

/** Booked days by `<employee id>:<time off type id>`. */
type BookedDaysByPersonAndType = ReadonlyMap<string, readonly BookedDay[]>;

/**
 * The allowances to create: one per person and type that has none for the year needed, which is
 * the year of each needed date or when the type starts for them later, and each later year they
 * have a day booked in.
 */
function missingAllowances(
  people: readonly Person[],
  policies: readonly TimeOffPolicy[],
  neededOn: readonly CalendarDate[],
  bookedDays: BookedDaysByPersonAndType,
) {
  const today = neededOn[0]!;
  const typeIds = [...new Set(policies.map(({ timeOffType }) => timeOffType.id))];
  return people.flatMap((person) =>
    typeIds.flatMap((typeId) => {
      const later = (bookedDays.get(`${person.employeeId}:${typeId}`) ?? [])
        .map(({ date }) => date)
        .filter((date) => date > today);
      const needed = [...neededOn, ...later].flatMap((date) => {
        const allowance = newAllowance(person, typeId, date);
        return allowance ? [{ employeeId: person.employeeId, ...allowance }] : [];
      });
      return [...new Map(needed.map((one) => [one.leaveYearStart, one])).values()];
    }),
  );
}

/** The lines that bring each open allowance to its target. */
async function differenceLines(
  dependencies: AllowanceEngineDependencies,
  tx: Tx,
  {
    people,
    open,
    cause,
    bookedDays,
    move,
  }: {
    people: readonly Person[];
    open: readonly Allowance[];
    cause: AllowanceCause;
    bookedDays: BookedDaysByPersonAndType;
    move: TermsMovePreview | undefined;
  },
): Promise<NewLedgerLine[]> {
  if (open.length === 0) {
    return [];
  }
  const { weeks, holidayDates, sums } = await readFigures(dependencies, tx, open, move);
  const carryOverTarget = await carryDaysOver(tx, { people, open, today: dependencies.today() });
  const personOf = new Map(people.map((person) => [person.employeeId, person]));
  return open.flatMap((allowance) => {
    const person = personOf.get(allowance.employeeId)!;
    const inputs: AllowanceInputs = {
      leaveYear: { start: allowance.leaveYearStart, end: allowance.leaveYearEnd },
      employments: person.periods,
      serviceStart: person.serviceStart,
      policies: datedPolicies(person, allowance),
      workingWeeks: weeks.get(allowance.employeeId)!,
      bankHolidays: holidayDates,
    };
    const booked = bookedLines(allowance, bookedDays, inputs);
    return ledgerDifference(
      allowance,
      [...calculateAllowance(inputs), ...booked, ...carryOverTarget(allowance, booked)],
      sums.get(allowance.id) ?? [],
      cause,
      previousCalculation(inputs, cause),
    );
  });
}

/** The working weeks, bank holidays and ledger sums the open allowances' calculations need. */
async function readFigures(
  { employees, bankHolidays }: AllowanceEngineDependencies,
  tx: Tx,
  open: readonly Allowance[],
  move: TermsMovePreview | undefined,
) {
  const from = open.map(({ leaveYearStart }) => leaveYearStart).toSorted()[0]!;
  const until = open
    .map(({ leaveYearEnd }) => leaveYearEnd)
    .toSorted()
    .at(-1)!;
  const [weeks, sums] = await Promise.all([
    employees.trusted(tx).readWorkingWeeks({
      employeeIds: [...new Set(open.map(({ employeeId }) => employeeId))],
      from,
      until,
      move,
    }),
    allowanceRepository(tx).findEngineSums(open.map(({ id }) => id)),
  ]);
  const holidays = await readBankHolidaysOf(bankHolidays, weeks, { from, until });
  const holidayDates = new Map(
    [...holidays].map(([calendar, days]) => [calendar, days.map(({ date }) => date)]),
  );
  return { weeks, holidayDates, sums };
}

/**
 * What each day booked in the allowance's leave year costs it, under the week of that day; only
 * the days the year charges and the person is employed on, as a booking stays when they leave.
 */
function bookedLines(
  allowance: Allowance,
  bookedDays: BookedDaysByPersonAndType,
  { employments, workingWeeks, bankHolidays, policies }: AllowanceInputs,
): BookedDayLine[] {
  const inYear = (
    bookedDays.get(`${allowance.employeeId}:${allowance.timeOffTypeId}`) ?? []
  ).filter(
    ({ date }) =>
      isWithin(date, allowance.leaveYearStart, allowance.leaveYearEnd) &&
      employments.some(({ startDate, endDate }) => isWithin(date, startDate, endDate)),
  );
  return chargedDays(inYear, policies).map(({ timeOffDayId, date, dayPart }) => {
    const { cost } = costOn({
      date,
      dayPart,
      workingWeeks,
      isBankHoliday: (calendar, day) => bankHolidays.get(calendar)?.includes(day) ?? false,
    });
    return {
      kind: "time_off_booked",
      allowanceRuleId: null,
      bankHolidayDate: null,
      timeOffDayId,
      amount: (-cost).toFixed(6),
      firstDate: date,
    };
  });
}

/** The calculation from the previous start or end date, so grants change from the right date. */
function previousCalculation(inputs: AllowanceInputs, cause: AllowanceCause) {
  if (cause.kind === "START_DATE_CHANGED") {
    return calculateAllowance({
      ...inputs,
      serviceStart: cause.previousStartDate,
      employments: inputs.employments.map((period, index) =>
        index === 0 ? { ...period, startDate: cause.previousStartDate } : period,
      ),
    });
  }
  if (cause.kind === "END_DATE_CHANGED") {
    return calculateAllowance({
      ...inputs,
      employments: inputs.employments.map((period, index, { length }) =>
        index === length - 1 ? { ...period, endDate: cause.previousEndDate } : period,
      ),
    });
  }
  return [];
}

/**
 * The allowance a person needs for a type: for the leave year they are in on `today`, or start in
 * later, unless one already overlaps it or they are employed on none of its days.
 */
function newAllowance(
  person: Person,
  timeOffTypeId: string,
  today: CalendarDate,
): Pick<Allowance, "timeOffTypeId" | "leaveYearStart" | "leaveYearEnd"> | null {
  const anchor = currentDayOf(person, timeOffTypeId, today);
  const version = person.timelineOf(timeOffTypeId).getVersionOnDate(anchor);
  if (!version?.leaveYear) {
    return null;
  }
  const { start, end } = leaveYearContaining(version.leaveYear, person.serviceStart, anchor);
  const overlaps = person.allowances.some(
    (allowance) =>
      allowance.timeOffTypeId === timeOffTypeId &&
      allowance.leaveYearStart <= end &&
      allowance.leaveYearEnd >= start,
  );
  const employed = person.periods.some(
    ({ startDate, endDate }) =>
      (startDate === null || startDate <= end) && (endDate === null || endDate >= start),
  );
  return overlaps || !employed ? null : { timeOffTypeId, leaveYearStart: start, leaveYearEnd: end };
}
