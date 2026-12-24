import { type CalendarDate, parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Money } from "@getbroccoli/sdk/money";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { ownTotals, type TotalRow } from "../db";
import type { ExpensesDependencies } from "./dependencies";
import { expenseProperty, readableExpenses } from "./expenseRecordType";
import { refreshEmployeeMileage } from "./mileageReprice";

export interface OwnTotal {
  total: Money;
  /** How many expenses or claims make up the total. */
  count: number;
}

/** What the caller still has to claim, what is on its way to them, and what was paid this year. */
export interface OwnTotals {
  toClaim: OwnTotal;
  onItsWay: OwnTotal;
  paid: OwnTotal;
}

export interface OwnTotalsService {
  readOwnTotals(ctx: SecurityContext): Promise<OwnTotals>;
}

export function createOwnTotalsService({
  orm,
  transact,
  companyCurrency,
  today = todayInLondon,
}: Pick<ExpensesDependencies, "orm" | "transact" | "companyCurrency"> & {
  today?: () => CalendarDate;
}): OwnTotalsService {
  return {
    async readOwnTotals(ctx) {
      const employeeId = ctx.user?.employeeId;
      if (!employeeId) throw new ApplicationError("FORBIDDEN", "Only an employee claims expenses.");
      const currency = await companyCurrency.read(ctx);
      const paidFrom = parseCalendarDate(`${today().slice(0, 4)}-01-01`)!;
      // The list prices these journeys again too, so the totals and the list agree.
      await transact((tx) => refreshEmployeeMileage(tx, employeeId));
      const totals = await ownTotals(orm, employeeId, {
        currency,
        paidFrom,
        readable: await readableExpenses(ctx, expenseProperty(orm)),
      });
      const money = ({ minor, count }: TotalRow) => ({ total: { minor, currency }, count });
      return {
        toClaim: money(totals.toClaim),
        onItsWay: money(totals.onItsWay),
        paid: money(totals.paid),
      };
    },
  };
}
