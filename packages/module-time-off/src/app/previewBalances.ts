import { type CalendarDate, isWithin } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";

import { type Allowance, allowanceRepository } from "../db";
import { chargedDays, type CostedDay, timeOffFigures, totalCost } from "../domain";
import { datedPolicies, type Person } from "./readPeople";
import type { ParsedBooking } from "./parseBooking";
import type { BalanceChange } from "./bookTimeOffService";
import { readUnusedCarriedDays } from "./carriedDays";

/** A booking made only to see what it does. */
interface TrialBooking {
  booked: readonly CostedDay[];
  /** The days left before it, by allowance. */
  remainingBefore: ReadonlyMap<string, number>;
  today: CalendarDate;
}

/** The days left in each of the person's leave years as the ledger stands. */
export async function readRemaining(tx: Tx, employeeId: string): Promise<Map<string, number>> {
  const repository = allowanceRepository(tx);
  const own = await repository.findByEmployees([employeeId]);
  const sums = await repository.findSumsByKind(own.map(({ id }) => id));
  return new Map(own.map(({ id }) => [id, timeOffFigures(sums.get(id) ?? []).remaining]));
}

/**
 * Each leave year's figures after the booking and before it. A year the booking creates has no
 * days left before it, so those come from the booking's cost.
 */
export async function balancesAfter(
  tx: Tx,
  person: Person,
  { employeeId, timeOffTypeId }: ParsedBooking,
  { booked, remainingBefore, today }: TrialBooking,
): Promise<BalanceChange[]> {
  const repository = allowanceRepository(tx);
  const isBookedIn = ({ leaveYearStart, leaveYearEnd }: Allowance) =>
    booked.some(({ date }) => isWithin(date, leaveYearStart, leaveYearEnd));
  const touched = (await repository.findByEmployees([employeeId])).filter(
    (allowance) => allowance.timeOffTypeId === timeOffTypeId && isBookedIn(allowance),
  );
  const sums = await repository.findSumsByKind(touched.map(({ id }) => id));
  const unusedCarried = await readUnusedCarriedDays(tx, touched);
  return touched.flatMap((allowance) => {
    const figures = timeOffFigures(sums.get(allowance.id) ?? []);
    const inYear = booked.filter(({ date }) =>
      isWithin(date, allowance.leaveYearStart, allowance.leaveYearEnd),
    );
    // A year can change how the type counts partway through: a booked day under allowance rules
    // shows the allowance's figures. A year with no day counted at all, such as one kept from
    // before its policy stopped counting, shows none.
    const timeline = person.timelineOf(timeOffTypeId);
    const balances = inYear.map(({ date }) => timeline.getVersionOnDate(date)?.balance);
    if (!balances.some((balance) => balance && balance !== "no_balance")) {
      return [];
    }
    const counted = balances.includes("balance_from_allowance");
    const cost = totalCost(chargedDays(inYear, datedPolicies(person, allowance)));
    return {
      periodStart: allowance.leaveYearStart,
      periodEnd: allowance.leaveYearEnd,
      balance: counted ? "balance_from_allowance" : "unlimited_balance",
      remainingBefore: counted
        ? (remainingBefore.get(allowance.id) ?? figures.remaining + cost)
        : null,
      remainingAfter: counted ? figures.remaining : null,
      usedBefore: figures.used - cost,
      usedAfter: figures.used,
      expiringCarriedOver: counted
        ? expiringBetween(
            { today, lastBooked: inYear.at(-1)!.date },
            allowance,
            unusedCarried.get(allowance.id) ?? 0,
          )
        : null,
    } satisfies BalanceChange;
  });
}

/** The unused carried days that are not gone today but are by the last booked day; null when none. */
function expiringBetween(
  { today, lastBooked }: { today: CalendarDate; lastBooked: CalendarDate },
  { carryOverExpiresOn }: Allowance,
  days: number,
): BalanceChange["expiringCarriedOver"] {
  return days > 0 &&
    carryOverExpiresOn !== null &&
    today <= carryOverExpiresOn &&
    carryOverExpiresOn < lastBooked
    ? { days, date: carryOverExpiresOn }
    : null;
}
