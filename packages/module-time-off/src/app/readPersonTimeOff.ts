import Big from "big.js";
import { parseUuid } from "@getbroccoli/sdk";
import { type CalendarDate, laterOf } from "@getbroccoli/sdk/dates";
import type { Transact } from "@getbroccoli/sdk/db";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";
import {
  type PersonVersion,
  personVersionsFrom,
  type TermsMovePreview,
  type WorkingWeek,
} from "@getbroccoli/sdk/employees";

import { type OfferStop, timeOffPolicyRepository } from "../db";
import { type PolicyVersion, type TimeOffType, upToHalfDay, yearlyDays } from "../domain";
import { type AllowanceEngineDependencies } from "./allowanceEngine";
import { readPeople } from "./readPeople";
import { byTypeOrder } from "./readTimeOffTypes";

/** One company time off type, with a person's rules for it from today on. */
export interface PersonTimeOff {
  timeOffType: TimeOffType;
  /**
   * Today's rules first, if any, then later changes; a null version is the person's own stop.
   * Empty: not offered to the person.
   */
  versions: PersonTimeOffVersion[];
}

export interface PersonTimeOffVersion extends PersonVersion<PolicyVersion | null> {
  /** Days a year for the person's own working week when the version starts; null without either. */
  yearlyEntitlement: { days: number; daysPerWeek: number } | null;
}

type Dependencies = Pick<AllowanceEngineDependencies, "employees" | "today"> & {
  transact: Transact;
};

/**
 * Each in-scope person's rules for every company time off type, in list order, marked as their
 * terms' or their own, from today (or `from`) on, by id; with `move`, as they would be after it.
 * Ids the caller may not read are left out.
 */
export async function readPersonTimeOff(
  { transact, employees, today }: Dependencies,
  ctx: SecurityContext,
  input: { employeeIds: readonly string[]; move?: TermsMovePreview; from?: CalendarDate },
): Promise<Map<string, PersonTimeOff[]>> {
  const scope = await ctx.recordScope("time_off", "read");
  const ids = [...new Set(input.employeeIds.map(parseUuid))].filter(
    (id): id is string => id !== null && isInRecordScope(scope, id),
  );
  if (ids.length === 0) return new Map();
  return transact(async (tx) => {
    const types = (await timeOffPolicyRepository(tx).findAllTypes()).sort(byTypeOrder);
    const { people, stopsOf } = await readPeople(employees, tx, ids, { move: input.move });
    const date: CalendarDate = input.from ?? today();
    const rows = new Map(
      people.map((person) => [
        person.employeeId,
        types.map((timeOffType) => ({
          timeOffType,
          versions: withOfferStops(
            personVersionsFrom(person.timelineOf(timeOffType.id), date),
            stopsOf(person.employeeId, timeOffType.id),
            date,
          ),
        })),
      ]),
    );
    const allVersions = [...rows.values()].flat().flatMap(({ versions }) => versions);
    const weeks = await employees.trusted(tx).readWorkingWeeks({
      employeeIds: ids,
      from: date,
      until: allVersions.reduce((last, { startDate }) => laterOf(last, startDate), date),
      move: input.move,
    });
    return new Map(
      [...rows].map(([employeeId, timeOff]) => [
        employeeId,
        timeOff.map(({ timeOffType, versions }) => ({
          timeOffType,
          versions: versions.map((version) => ({
            ...version,
            yearlyEntitlement: yearlyEntitlementOf(version, weeks.get(employeeId) ?? []),
          })),
        })),
      ]),
    );
  });
}

/** Days a year for the working week the person has when the version starts. */
function yearlyEntitlementOf(
  { version, startDate }: PersonVersion<PolicyVersion | null>,
  weeks: readonly WorkingWeek[],
): PersonTimeOffVersion["yearlyEntitlement"] {
  const yearly = version?.rules.find((rule) => rule.kind === "yearly_entitlement");
  const minutes = weeks.findLast((week) => week.startDate <= startDate)?.minutes;
  if (!yearly || !minutes) return null;
  const daysPerWeek = minutes.filter((day) => day > 0).length;
  return { days: upToHalfDay(yearlyDays(yearly, Big(daysPerWeek))).toNumber(), daysPerWeek };
}

/** The versions with the person's stops from `date` on, as their own null versions, by date. */
function withOfferStops(
  versions: PersonVersion<PolicyVersion>[],
  stops: readonly OfferStop[],
  date: CalendarDate,
): PersonVersion<PolicyVersion | null>[] {
  const shown = stops
    .filter(({ endDate }) => endDate === null || endDate >= date)
    .map(({ startDate, endDate }) => ({
      source: "their_own" as const,
      startDate: startDate < date ? date : startDate,
      endDate,
      version: null,
    }));
  return [...versions, ...shown].toSorted((a, b) => a.startDate.localeCompare(b.startDate));
}
