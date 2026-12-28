import type { Logger } from "@getbroccoli/sdk";
import { type CalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Transact } from "@getbroccoli/sdk/db";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import type { Employees } from "@getbroccoli/sdk/employees";

import type { AllowanceCause } from "../domain";
import type { TimeOffService } from "./timeOffService";

/**
 * Every day at 00:10 London time, ensures every employee's allowances as the system: it starts
 * the new leave year, repairs what a lost event missed in leave years that have not ended and
 * picks up changed bank holidays. A failed batch is logged and left for the next run.
 */
export function ensureAllowancesJob({
  transact,
  logger,
  timeOff,
  employees,
  today = todayInLondon,
}: {
  transact: Transact;
  logger: Logger;
  timeOff: TimeOffService;
  employees: Employees;
  today?: () => CalendarDate;
}): JobHandlers {
  const system = PrincipalSecurityContext.system();
  return {
    "timeOff.ensureAllowances": {
      schedule: { cron: "10 0 * * *", timeZone: "Europe/London", payload: {} },
      // One run walks every employee; an hour keeps a large workspace from running twice at once.
      expireInSeconds: 60 * 60,
      run: async () => {
        const cause = causeOn(today());
        const totals = {
          employeeCount: 0,
          allowancesCreated: 0,
          linesAppended: 0,
          failedBatches: 0,
        };
        let after: string | null = null;
        let hasNextPage = true;
        while (hasNextPage) {
          const page = await employees.list(system, { first: BATCH_SIZE, after });
          const employeeIds = page.edges.map(({ node }) => node.id);
          try {
            const ensured = await transact((tx) =>
              timeOff.ensureAllowances(system, tx, { employeeIds, cause }),
            );
            totals.allowancesCreated += ensured.allowancesCreated;
            totals.linesAppended += ensured.linesAppended;
          } catch (error) {
            totals.failedBatches += 1;
            logger.error(
              {
                causeKind: cause.kind,
                employeeCount: employeeIds.length,
                firstEmployeeId: employeeIds[0],
                kind: (error as Error | undefined)?.constructor?.name,
              },
              "Allowance batch failed",
            );
          }
          totals.employeeCount += employeeIds.length;
          ({ endCursor: after, hasNextPage } = page.pageInfo);
        }
        logger.info({ causeKind: cause.kind, ...totals }, "Allowances ensured for every employee");
      },
      onFailed: () => {
        logger.error("Allowances not ensured: the daily run failed every attempt");
        return Promise.resolve();
      },
    },
  };
}

const BATCH_SIZE = 100;

/** Shortcut: every standard policy's leave year starts on 1 January; an anniversary year reads as a daily check. */
function causeOn(date: CalendarDate): AllowanceCause {
  return { kind: date.endsWith("-01-01") ? "LEAVE_YEAR_STARTED" : "DAILY_CHECK", ref: date };
}
