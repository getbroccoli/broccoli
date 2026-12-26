import { type FieldError, invalidInput } from "@getbroccoli/sdk";
import { type CalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { Allowance } from "../db";
import type { TimeOffFigures } from "../domain";
import {
  applyBalanceChange,
  type BalanceChangeDependencies,
  readFigures,
} from "./applyBalanceChange";
import { changeCurrentCard, findAllowance, parseReasonAndRequest } from "./currentCard";
import {
  type BalanceChange,
  carriedOverDaysChange,
  openingBalanceChange,
} from "./parseBalanceChange";
import type { EmployeeTimeOffType } from "./readTimeOffTypes";

/** What a person starts a leave year with, when an admin enters it. Admins only. */
export interface CarryOverService {
  /**
   * Sets the days carried into the current or the next leave year, instead of what the policy
   * would carry; returns the person's figures today for that type.
   */
  setCarriedOverDays(
    ctx: SecurityContext,
    input: CarriedOverDaysInput,
  ): Promise<EmployeeTimeOffType>;
  /**
   * Sets all the days the person has left on a date, in place of any carried days; returns the
   * person's figures today for that type.
   */
  setOpeningBalance(ctx: SecurityContext, input: OpeningBalanceInput): Promise<EmployeeTimeOffType>;
  /** What setting the carried days would do; saves nothing. */
  previewCarriedOverDays(
    ctx: SecurityContext,
    input: Omit<CarriedOverDaysInput, "comment" | "requestId">,
  ): Promise<LeaveYearChange>;
  /** What setting the opening balance would do; saves nothing. */
  previewOpeningBalance(
    ctx: SecurityContext,
    input: Omit<OpeningBalanceInput, "comment" | "requestId">,
  ): Promise<LeaveYearChange>;
}

export interface CarriedOverDaysInput {
  /** The person's current balance. */
  allowanceId: string;
  leaveYear: "current_leave_year" | "next_leave_year";
  /** All the days carried in, not a change to them. */
  days: number;
  /** Their last day, within that leave year; null when they do not expire. */
  useBy: string | null;
  comment: string;
  /** Made once per change the admin means, so sending it again changes nothing. */
  requestId?: string | null;
}

export interface OpeningBalanceInput {
  /** The person's current balance. */
  allowanceId: string;
  /** The days left after all of the leave year's public holidays; below 0 when they owe days. */
  daysLeft: number;
  /** The date they had them: in this leave year up to today, or the first day of the next. */
  asOf: string;
  comment: string;
  /** Made once per change the admin means, so sending it again changes nothing. */
  requestId?: string | null;
}

/** A leave year's figures before and after a change. */
export interface LeaveYearChange {
  leaveYearStart: CalendarDate;
  leaveYearEnd: CalendarDate;
  before: TimeOffFigures;
  after: TimeOffFigures;
}

type CarryOverDependencies = Pick<ModuleDependencies, "transact" | "logger"> &
  BalanceChangeDependencies;

export function createCarryOverService({
  today = todayInLondon,
  ...rest
}: Omit<CarryOverDependencies, "today"> & { today?: () => CalendarDate }): CarryOverService {
  const dependencies = { ...rest, today };
  return {
    setCarriedOverDays: (ctx, input) =>
      save(dependencies, ctx, input, (allowance) => carriedOverDaysChange(allowance, input)),
    setOpeningBalance: (ctx, input) =>
      save(dependencies, ctx, input, (allowance, date) =>
        openingBalanceChange(allowance, input, date),
      ),
    previewCarriedOverDays: (ctx, input) =>
      preview(dependencies, ctx, input, (allowance) => carriedOverDaysChange(allowance, input)),
    previewOpeningBalance: (ctx, input) =>
      preview(dependencies, ctx, input, (allowance, date) =>
        openingBalanceChange(allowance, input, date),
      ),
  };
}

type ParseChange = (allowance: Allowance, today: CalendarDate) => BalanceChange;

async function save(
  dependencies: CarryOverDependencies,
  ctx: SecurityContext,
  input: { allowanceId: string; comment: string; requestId?: string | null },
  parseChange: ParseChange,
): Promise<EmployeeTimeOffType> {
  const allowance = await findAllowance(dependencies.transact, input.allowanceId);
  await ctx.requireInScope("time_off", "update", allowance.employeeId);
  const change = parseChange(allowance, dependencies.today());
  const errors: FieldError[] = [];
  const request = parseReasonAndRequest(input, errors);
  if (errors.length > 0) {
    throw invalidInput(errors);
  }
  const { card, result } = await dependencies.transact((tx) =>
    changeCurrentCard(dependencies, tx, allowance, () =>
      applyBalanceChange(dependencies, ctx, tx, { allowance, change, request }),
    ),
  );
  dependencies.logger.info(
    {
      allowanceId: result.target.id,
      employeeId: allowance.employeeId,
      timeOffTypeId: allowance.timeOffTypeId,
      causeKind: change.causeKind,
      days: change.days,
      lineId: result.lineId,
      repeated: result.lineId === null,
    },
    "Set starting balance",
  );
  return card;
}

/** Makes the change, reads the figures and rolls it back. */
async function preview(
  dependencies: CarryOverDependencies,
  ctx: SecurityContext,
  input: { allowanceId: string },
  parseChange: ParseChange,
): Promise<LeaveYearChange> {
  const allowance = await findAllowance(dependencies.transact, input.allowanceId);
  await ctx.requireInScope("time_off", "update", allowance.employeeId);
  const change = parseChange(allowance, dependencies.today());
  const request = { comment: "Preview", requestId: crypto.randomUUID() };
  try {
    await dependencies.transact(async (tx) => {
      const { result } = await changeCurrentCard(dependencies, tx, allowance, () =>
        applyBalanceChange(dependencies, ctx, tx, { allowance, change, request }),
      );
      throw new ChangePreviewed({
        leaveYearStart: result.target.leaveYearStart,
        leaveYearEnd: result.target.leaveYearEnd,
        before: result.before,
        after: await readFigures(tx, result.target),
      });
    });
  } catch (error) {
    if (error instanceof ChangePreviewed) {
      return error.change;
    }
    throw error;
  }
  throw new Error("A preview ends by rolling its change back.");
}

/** Thrown to roll a preview's writes back, carrying what it found. */
class ChangePreviewed extends Error {
  constructor(readonly change: LeaveYearChange) {
    super("Change previewed");
  }
}
