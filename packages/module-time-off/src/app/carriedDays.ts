import Big from "big.js";
import { addDays, type CalendarDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";

import {
  type Allowance,
  allowanceRepository,
  carryOverRepository,
  type FixedCarryOver,
} from "../db";
import {
  type BookedDayLine,
  carriedInto,
  type CarryOverLine,
  carryOverLines,
  timeOffFigures,
  unusedCarriedDays,
  useByDateAfter,
} from "../domain";
import type { Person } from "./readPeople";

/** What an allowance's carried days and the ones that expired should add up to now. */
export type CarryOverTarget = (
  allowance: Allowance,
  booked: readonly BookedDayLine[],
) => CarryOverLine[];

/**
 * Fixes the days that carry into each allowance whose leave year followed one that ended,
 * saving their last day, and returns every allowance's carry-over target. Days once carried are
 * worked out again only for a leave year that began after a changed end date, and days an admin
 * set never.
 */
export async function carryDaysOver(
  tx: Tx,
  {
    people,
    allowances,
    today,
    endDateChangedFrom,
  }: {
    people: readonly Person[];
    allowances: readonly Allowance[];
    today: CalendarDate;
    /** The first day a changed end date affects; null when something else changed. */
    endDateChangedFrom: CalendarDate | null;
  },
): Promise<CarryOverTarget> {
  const carryOvers = carryOverRepository(tx);
  const fixed = await carryOvers.findFixed(allowances.map(({ id }) => id));
  for (const id of affectedByEndDate(allowances, fixed, endDateChangedFrom)) {
    fixed.delete(id);
  }
  const personOf = new Map(people.map((person) => [person.employeeId, person]));
  const endings = allowances.flatMap((allowance) =>
    fixed.has(allowance.id)
      ? []
      : (endedYearBefore(allowance, personOf.get(allowance.employeeId)!, today) ?? []),
  );
  const carried = await daysCarriedFrom(tx, endings);
  for (const [expiresOn, group] of Map.groupBy(carried, (one) => one.expiresOn)) {
    await carryOvers.setExpiry(
      group.map(({ allowanceId }) => allowanceId),
      expiresOn,
    );
  }
  const carriedOf = new Map(carried.map((one) => [one.allowanceId, one]));
  return (allowance, booked) => {
    const kept = fixed.get(allowance.id);
    const now = kept
      ? { days: kept.days, expiresOn: allowance.carryOverExpiresOn }
      : carriedOf.get(allowance.id);
    return now
      ? carryOverLines({
          leaveYear: { start: allowance.leaveYearStart, end: allowance.leaveYearEnd },
          days: now.days,
          expiresOn: now.expiresOn,
          usedFrom: kept?.openedOn ?? allowance.leaveYearStart,
          booked,
          today,
        })
      : [];
  };
}

/** The allowances that began after a changed end date, without those whose days an admin set. */
function affectedByEndDate(
  allowances: readonly Allowance[],
  fixed: ReadonlyMap<string, FixedCarryOver>,
  changedFrom: CalendarDate | null,
): string[] {
  return changedFrom === null
    ? []
    : allowances
        .filter(
          ({ id, leaveYearStart }) => leaveYearStart >= changedFrom && !fixed.get(id)?.setByAdmin,
        )
        .map(({ id }) => id);
}

/** The carried days each allowance's leave has not used by their last day, for allowances with one. */
export async function readUnusedCarriedDays(
  tx: Tx,
  allowances: readonly Allowance[],
): Promise<Map<string, number>> {
  const expiring = allowances.filter(({ carryOverExpiresOn }) => carryOverExpiresOn !== null);
  if (expiring.length === 0) {
    return new Map();
  }
  const ids = expiring.map(({ id }) => id);
  const fixed = await carryOverRepository(tx).findFixed(ids);
  const sums = await allowanceRepository(tx).findEngineSums(ids);
  return new Map(
    expiring.map(({ id, leaveYearStart, carryOverExpiresOn }) => [
      id,
      unusedCarriedDays({
        days: fixed.get(id)?.days ?? 0,
        expiresOn: carryOverExpiresOn!,
        usedFrom: fixed.get(id)?.openedOn ?? leaveYearStart,
        booked: (sums.get(id) ?? []).flatMap(({ bookedDate, amount }) =>
          bookedDate ? [{ firstDate: bookedDate, amount }] : [],
        ),
      }),
    ]),
  );
}

/** What a leave year's unused days may carry into the next one. */
export interface CarryOverAhead {
  /** The most days; null has no limit. */
  maxDays: number | null;
  /** Their last day; null when they do not expire. */
  expiresOn: CalendarDate | null;
}

/**
 * What the policy on the leave year's last day carries over; null when it carries nothing, the
 * next year does not count from an allowance or the person has left by then.
 */
export function carryOverAhead(
  person: Person,
  { timeOffTypeId, leaveYearEnd }: Pick<Allowance, "timeOffTypeId" | "leaveYearEnd">,
): CarryOverAhead | null {
  const timeline = person.timelineOf(timeOffTypeId);
  const rule = timeline.getVersionOnDate(leaveYearEnd)?.carryOver;
  const nextStart = addDays(leaveYearEnd, 1);
  return rule &&
    rule.maxDays !== 0 &&
    timeline.getVersionOnDate(nextStart)?.balance === "balance_from_allowance" &&
    worksOn(person, nextStart)
    ? {
        maxDays: rule.maxDays,
        expiresOn: rule.useBy && useByDateAfter(rule.useBy, leaveYearEnd),
      }
    : null;
}

/** The carried days' last day and the days still to use by it, 0 once it has passed; null when they do not expire. */
export function carryOverExpiry(
  { carryOverExpiresOn: date }: Allowance,
  days: number,
  today: CalendarDate,
): { days: number; date: CalendarDate } | null {
  return date && { days: date >= today ? days : 0, date };
}

/**
 * What carries into the next leave year, whose allowance may exist already. Days an admin fixed
 * for it win over the policy, which then carries nothing.
 */
export function nextCarryOver(
  { rule, allowance }: { rule: CarryOverAhead | null; allowance: Allowance | undefined },
  fixedCarryOvers: ReadonlyMap<string, { days: number }>,
): (CarryOverAhead & { days: number | null }) | null {
  const fixed = allowance && fixedCarryOvers.get(allowance.id);
  if (fixed) {
    return fixed.days > 0
      ? { days: fixed.days, maxDays: null, expiresOn: allowance.carryOverExpiresOn }
      : null;
  }
  return rule && { days: null, ...rule };
}

/** A leave year that ended and the one after it, which takes its days. */
interface EndedYear {
  ended: Allowance;
  next: Allowance;
  rule: CarryOverAhead;
}

/** The leave year that ended the day before the allowance's began, when it carries days over. */
function endedYearBefore(next: Allowance, person: Person, today: CalendarDate): EndedYear | null {
  const lastDay = addDays(next.leaveYearStart, -1);
  const ended = person.allowances.find(
    ({ timeOffTypeId, leaveYearEnd }) =>
      timeOffTypeId === next.timeOffTypeId && leaveYearEnd === lastDay,
  );
  const rule = lastDay < today && ended ? carryOverAhead(person, ended) : null;
  if (!ended || !rule) {
    return null;
  }
  // A leave year shortened by a rules change can end before the day comes.
  const expiresOn =
    rule.expiresOn && rule.expiresOn > next.leaveYearEnd ? next.leaveYearEnd : rule.expiresOn;
  return { ended, next, rule: { ...rule, expiresOn } };
}

function worksOn({ periods }: Person, date: CalendarDate): boolean {
  return periods.some(
    ({ startDate, endDate }) =>
      (startDate === null || startDate <= date) && (endDate === null || endDate >= date),
  );
}

/** The days left of each ended year that carry into the next; years that leave none are left out. */
async function daysCarriedFrom(tx: Tx, endings: readonly EndedYear[]) {
  if (endings.length === 0) {
    return [];
  }
  const endedIds = endings.map(({ ended }) => ended.id);
  const sums = await allowanceRepository(tx).findSumsByKind(endedIds);
  // Read again: correcting an ended year may just have saved its carried days' last day.
  const endedYears = await allowanceRepository(tx).findByIds(endedIds);
  const unused = await readUnusedCarriedDays(
    tx,
    endedYears.filter(({ carryOverExpiresOn: date, leaveYearEnd }) => date && date <= leaveYearEnd),
  );
  return endings.flatMap(({ ended, next, rule }) => {
    const kinds = sums.get(ended.id) ?? [];
    const expired = kinds.find(({ kind }) => kind === "carry_over_expired")?.amount ?? 0;
    const days = carriedInto({
      remaining: timeOffFigures(kinds).remaining,
      lapsed: Big(unused.get(ended.id) ?? 0)
        .plus(expired)
        .toNumber(),
      maxDays: rule.maxDays,
    });
    return days > 0 ? [{ allowanceId: next.id, days, expiresOn: rule.expiresOn }] : [];
  });
}
