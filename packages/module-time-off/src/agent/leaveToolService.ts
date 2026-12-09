import { ApplicationError } from "@getbroccoli/sdk";
import { type CalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { BankHolidays } from "@getbroccoli/sdk/bankHolidays";
import { NO_EMPLOYEE } from "@getbroccoli/sdk/agents";
import type { Approvals } from "@getbroccoli/sdk/approvals";
import type { Records } from "@getbroccoli/sdk/records";

import { createBookTimeOffService, createTimeOffRequestService, type TimeOffService } from "../app";
import {
  bookingOf,
  type LeaveBalance,
  type LeaveInput,
  type LeavePreview,
  type LeaveRequestInput,
  type LeaveRequestResult,
  leaveTypeOf,
  previewOf,
  requestOutcomeOf,
  WHEN_YOU_ASK,
} from "./leaveAnswers";

/** The caller's own time off, as their agent reads and asks for it; only in a build with time off. */
export interface McpLeaveToolService {
  /** The caller's own time off types this leave year, with figures and how asking for each goes. */
  myLeaveBalance: (ctx: SecurityContext) => Promise<LeaveBalance>;
  /** What the caller's own time off would cost, day by day, and do to their balance. */
  previewLeave: (ctx: SecurityContext, input: LeaveInput) => Promise<LeavePreview>;
  /** Asks for, or books, the caller's own time off; refused unless it costs `expectedDays`. */
  requestLeave: (ctx: SecurityContext, input: LeaveRequestInput) => Promise<LeaveRequestResult>;
}

export function createMcpLeaveToolService({
  timeOff,
  bankHolidays,
  approvals,
  today = todayInLondon,
  ...dependencies
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  timeOff: TimeOffService;
  employees: Employees;
  bankHolidays: BankHolidays;
  approvals: Approvals;
  records: Records;
  today?: () => CalendarDate;
}): McpLeaveToolService {
  const timeOffServices = { ...dependencies, timeOff, bankHolidays, approvals, today };
  const bookings = createBookTimeOffService(timeOffServices);
  const requests = createTimeOffRequestService(timeOffServices);
  const whenYouAsk = async (ctx: SecurityContext, typeIds: readonly string[]) =>
    new Map(
      [...(await requests.ownTimeOffModes(ctx, typeIds))].map(([id, mode]) => [
        id,
        WHEN_YOU_ASK[mode],
      ]),
    );
  return {
    async myLeaveBalance(ctx) {
      const employeeId = ctx.user?.employeeId;
      if (!employeeId) {
        return { today: today(), types: [], reason: NO_EMPLOYEE };
      }
      const types =
        (await timeOff.readTimeOffTypes(ctx, { employeeIds: [employeeId] })).get(employeeId) ?? [];
      const asking = await whenYouAsk(
        ctx,
        types.map(({ timeOffType }) => timeOffType.id),
      );
      return {
        today: today(),
        types: types.map((type) => leaveTypeOf(type, asking.get(type.timeOffType.id)!)),
        reason: null,
      };
    },
    async previewLeave(ctx, input) {
      const employeeId = requireEmployee(ctx);
      const preview = await bookings.previewBooking(ctx, { ...bookingOf(input), employeeId });
      const asking = await whenYouAsk(ctx, [input.timeOffTypeId]);
      return previewOf(preview, asking.get(input.timeOffTypeId)!);
    },
    async requestLeave(ctx, { note, expectedDays, ...input }) {
      const saved = await requests.saveOwnTimeOff(ctx, {
        ...bookingOf(input),
        note: note ?? null,
        expectedDays,
      });
      return {
        outcome: requestOutcomeOf(saved.status),
        timeOffId: saved.id,
        totalDays: saved.cost,
      };
    },
  };
}

function requireEmployee(ctx: SecurityContext): string {
  const employeeId = ctx.user?.employeeId;
  if (!employeeId) {
    throw new ApplicationError("FORBIDDEN", NO_EMPLOYEE);
  }
  return employeeId;
}
