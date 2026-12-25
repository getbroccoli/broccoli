import { parseUuid } from "@getbroccoli/sdk";
import { addDays, type CalendarDate, isWithin } from "@getbroccoli/sdk/dates";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  type Allowance,
  allowanceRepository,
  type BookedDay,
  carryOverRepository,
  type FixedCarryOver,
  timeOffRepository,
} from "../db";
import {
  dayCount,
  type LedgerLineKind,
  type PolicyVersion,
  type TimeOffPolicy,
  timeOffFigures,
  type TimeOffType,
  type TimeOffTypeKey,
} from "../domain";
import { type AllowanceEngineDependencies } from "./allowanceEngine";
import { type CarryOverAhead, carryOverAhead, readUnusedCarriedDays } from "./carriedDays";
import { type Person, readPeople } from "./readPeople";

/** One time off type a person has in their current leave year, with its figures in days. */
export interface EmployeeTimeOffType {
  employeeId: string;
  timeOffType: TimeOffType;
  balance: PolicyVersion["balance"];
  /** The allowance the figures come from; set on `balance_from_allowance` only. */
  allowanceId: string | null;
  /** The leave year, or the calendar year for a type with no balance. */
  periodStart: CalendarDate;
  periodEnd: CalendarDate;
  /** Set on `balance_from_allowance` only. */
  entitlement: number | null;
  /** Days carried over from the leave year before, minus the ones that expired. */
  carriedOver: number | null;
  bankHolidays: number | null;
  remaining: number | null;
  /** Days used from an allowance, or recorded for a type with no balance, in the period. */
  used: number;
  /** Days of requested time off waiting for approval in the period; a half day counts 0.5. */
  waiting: number;
  /** The carried over days not used yet and their last day; null when none will expire. */
  carryOverExpiry: { days: number; date: CalendarDate } | null;
  /** What carries into the next leave year; null when nothing does. */
  nextCarryOver: (CarryOverAhead & { days: number | null }) | null;
}

type Dependencies = Pick<AllowanceEngineDependencies, "employees" | "today"> & {
  transact: Transact;
};

/** A type to show for one person: how it counts, the period read and, unless it has no balance, the allowance. */
interface ShownType {
  employeeId: string;
  policy: { timeOffType: TimeOffType; balance: PolicyVersion["balance"] };
  period: { start: CalendarDate; end: CalendarDate };
  allowance: Allowance | null;
  /** What the policy carries into the next leave year, and that year's allowance once it exists. */
  ahead: { rule: CarryOverAhead | null; allowance: Allowance | undefined };
}

const NOTHING_AHEAD: ShownType["ahead"] = { rule: null, allowance: undefined };

/** What the shown types' figures are made of: ledger sums by allowance, and days recorded. */
interface Figures {
  sums: Map<string, { kind: LedgerLineKind; amount: number }[]>;
  recorded: { employeeId: string; timeOffTypeId: string; year: number; days: number }[];
  /** Days of requested time off over every shown period, by `employeeId:timeOffTypeId`. */
  waiting: Map<string, BookedDay[]>;
  /** Carried over days not used yet, by allowance id. */
  unusedCarried: Map<string, number>;
  /** The days an admin fixed for next leave years already, by allowance id. */
  fixedCarryOvers: Map<string, FixedCarryOver>;
}

const TYPE_ORDER: readonly TimeOffTypeKey[] = ["annual_leave", "sickness", "family_leave", "other"];

/**
 * Each in-scope employee's time off types for the leave year containing today, or their start
 * when it is later, by id; ids the caller may not read are left out.
 */
export async function readTimeOffTypes(
  { transact, employees, today }: Dependencies,
  ctx: SecurityContext,
  input: { employeeIds: readonly string[] },
): Promise<Map<string, EmployeeTimeOffType[]>> {
  const ids = await readableIds(ctx, input.employeeIds);
  if (ids.length === 0) {
    return new Map();
  }
  return transact((tx) => readTimeOffTypesInTransaction({ employees, today }, tx, ids));
}

/** Trusted: the employees' time off types as `readTimeOffTypes` reads them, in the caller's transaction. */
export async function readTimeOffTypesInTransaction(
  { employees, today }: Omit<Dependencies, "transact">,
  tx: Tx,
  employeeIds: readonly string[],
): Promise<Map<string, EmployeeTimeOffType[]>> {
  const { people, policies } = await readPeople(employees, tx, employeeIds);
  const shown = people.map((person) => shownTypes(person, policies, today()));
  const figures = await readFigures(tx, employeeIds, shown.flat());
  return new Map(
    people.map(({ employeeId }, index) => [
      employeeId,
      shown[index]!.map((type) => toEmployeeTimeOffType(type, figures, today())),
    ]),
  );
}

/** Annual leave, Sickness, Family leave, Other, then the company's own types by name. */
export function byTypeOrder(
  a: { name: string; typeKey: TimeOffTypeKey | null },
  b: { name: string; typeKey: TimeOffTypeKey | null },
): number {
  const rank = ({ typeKey }: { typeKey: TimeOffTypeKey | null }) =>
    typeKey === null ? TYPE_ORDER.length : TYPE_ORDER.indexOf(typeKey);
  return rank(a) - rank(b) || a.name.localeCompare(b.name);
}

export function calendarYearOf(date: CalendarDate): { start: CalendarDate; end: CalendarDate } {
  const year = date.slice(0, 4);
  return { start: `${year}-01-01` as CalendarDate, end: `${year}-12-31` as CalendarDate };
}

async function readableIds(
  ctx: SecurityContext,
  employeeIds: readonly string[],
): Promise<string[]> {
  const scope = await ctx.recordScope("time_off", "read");
  return [...new Set(employeeIds.map(parseUuid).filter((id): id is string => id !== null))].filter(
    (id) => isInRecordScope(scope, id),
  );
}

/** The person's types on today, or on their start when it is later, Annual leave first. */
function shownTypes(
  person: Person,
  policies: readonly TimeOffPolicy[],
  today: CalendarDate,
): ShownType[] {
  const date = person.serviceStart && person.serviceStart > today ? person.serviceStart : today;
  const types = new Map(policies.map(({ timeOffType }) => [timeOffType.id, timeOffType]));
  return [...types.values()].sort(byTypeOrder).flatMap((type) => {
    const version = person.timelineOf(type.id).getVersionOnDate(date);
    const shown =
      version && shownType(person, { timeOffType: type, balance: version.balance }, date);
    return shown ? [shown] : [];
  });
}

/** The type under `policy` on `date`, or null when the person has no period to show for it. */
function shownType(
  person: Person,
  policy: ShownType["policy"],
  date: CalendarDate,
): ShownType | null {
  const { employeeId } = person;
  if (policy.balance === "no_balance") {
    const year = calendarYearOf(date);
    return person.periods.some((period) => overlaps(period, year))
      ? { employeeId, policy, period: year, allowance: null, ahead: NOTHING_AHEAD }
      : null;
  }
  const allowance = person.allowances.find(
    ({ timeOffTypeId, leaveYearStart, leaveYearEnd }) =>
      timeOffTypeId === policy.timeOffType.id && leaveYearStart <= date && date <= leaveYearEnd,
  );
  return allowance
    ? {
        employeeId,
        policy,
        period: { start: allowance.leaveYearStart, end: allowance.leaveYearEnd },
        allowance,
        ahead:
          policy.balance === "balance_from_allowance"
            ? {
                rule: carryOverAhead(person, allowance),
                allowance: person.allowances.find(
                  ({ timeOffTypeId, leaveYearStart }) =>
                    timeOffTypeId === allowance.timeOffTypeId &&
                    leaveYearStart === addDays(allowance.leaveYearEnd, 1),
                ),
              }
            : NOTHING_AHEAD,
      }
    : null;
}

async function readFigures(
  tx: Tx,
  employeeIds: readonly string[],
  shown: readonly ShownType[],
): Promise<Figures> {
  const allowanceIds = shown.flatMap(({ allowance }) => (allowance ? [allowance.id] : []));
  const years = shown.flatMap(({ period, allowance }) => (allowance ? [] : [period]));
  const sums = await allowanceRepository(tx).findSumsByKind(allowanceIds);
  const recorded =
    years.length === 0
      ? []
      : await timeOffRepository(tx).sumRecordedDays({
          employeeIds,
          from: years.map(({ start }) => start).sort()[0]!,
          until: years
            .map(({ end }) => end)
            .sort()
            .at(-1)!,
        });
  const waiting =
    shown.length === 0
      ? []
      : await timeOffRepository(tx).findBookedDays({
          employeeIds,
          from: shown.map(({ period }) => period.start).sort()[0]!,
          until: shown
            .map(({ period }) => period.end)
            .sort()
            .at(-1)!,
          statuses: ["pending_approval"],
        });
  const nextIds = shown.flatMap(({ ahead }) => (ahead.allowance ? [ahead.allowance.id] : []));
  return {
    unusedCarried: await readUnusedCarriedDays(
      tx,
      shown.flatMap(({ allowance }) => allowance ?? []),
    ),
    fixedCarryOvers:
      nextIds.length === 0 ? new Map() : await carryOverRepository(tx).findFixed(nextIds),
    sums,
    recorded,
    waiting: Map.groupBy(waiting, (day) => `${day.employeeId}:${day.timeOffTypeId}`),
  };
}

function toEmployeeTimeOffType(
  { employeeId, policy, period, allowance, ahead }: ShownType,
  figures: Figures,
  today: CalendarDate,
): EmployeeTimeOffType {
  const { sums, recorded, waiting } = figures;
  const { timeOffType, balance } = policy;
  const row = {
    employeeId,
    timeOffType,
    balance,
    periodStart: period.start,
    periodEnd: period.end,
    waiting: dayCount(
      (waiting.get(`${employeeId}:${timeOffType.id}`) ?? []).filter(({ date }) =>
        isWithin(date, period.start, period.end),
      ),
    ),
  };
  const noFigures = {
    allowanceId: null,
    entitlement: null,
    carriedOver: null,
    bankHolidays: null,
    remaining: null,
    carryOverExpiry: null,
    nextCarryOver: null,
  };
  if (!allowance) {
    const days = recorded.find(
      (line) =>
        line.employeeId === employeeId &&
        line.timeOffTypeId === timeOffType.id &&
        line.year === Number(period.start.slice(0, 4)),
    );
    return { ...row, ...noFigures, used: days?.days ?? 0 };
  }
  const allowanceFigures = timeOffFigures(sums.get(allowance.id) ?? []);
  return balance === "balance_from_allowance"
    ? {
        ...row,
        allowanceId: allowance.id,
        ...allowanceFigures,
        carryOverExpiry: carryOverExpiry(allowance, figures, today),
        nextCarryOver: nextCarryOver(ahead, figures),
      }
    : { ...row, ...noFigures, used: allowanceFigures.used };
}

function carryOverExpiry(
  { id, carryOverExpiresOn: date }: Allowance,
  { unusedCarried }: Figures,
  today: CalendarDate,
): EmployeeTimeOffType["carryOverExpiry"] {
  const days = unusedCarried.get(id) ?? 0;
  return date && date >= today && days > 0 ? { days, date } : null;
}

/** Days an admin fixed for the next leave year win over the policy, which then carries nothing. */
function nextCarryOver(
  { rule, allowance }: ShownType["ahead"],
  { fixedCarryOvers }: Figures,
): EmployeeTimeOffType["nextCarryOver"] {
  const fixed = allowance && fixedCarryOvers.get(allowance.id);
  if (fixed) {
    return fixed.days > 0
      ? { days: fixed.days, maxDays: null, expiresOn: allowance.carryOverExpiresOn }
      : null;
  }
  return rule && { days: null, ...rule };
}

function overlaps(
  period: { startDate: CalendarDate | null; endDate: CalendarDate | null },
  range: { start: CalendarDate; end: CalendarDate },
): boolean {
  return (
    (period.startDate === null || period.startDate <= range.end) &&
    (period.endDate === null || period.endDate >= range.start)
  );
}
