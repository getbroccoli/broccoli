import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type { EventHandlers } from "@getbroccoli/sdk/events";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import type { AllowanceCause } from "../domain";
import type { TimeOffService } from "./timeOffService";

interface AllowanceEventDependencies {
  timeOff: Pick<TimeOffService, "ensureAllowances">;
  transact: Transact;
  logger: Logger;
}

/**
 * Ensures allowances as the system after people are added, or their start or end dates, working
 * weeks or terms change.
 */
export function allowanceEventHandlers(dependencies: AllowanceEventDependencies): EventHandlers {
  return {
    "employees.added": ({ employeeIds }) =>
      ensureAllowances(dependencies, employeeIds, { kind: "EMPLOYEE_ADDED", ref: null }),
    "employees.start_date_changed": ({ employeeId, startDate, previousStartDate }) =>
      ensureAllowances(dependencies, [employeeId], {
        kind: "START_DATE_CHANGED",
        ref: startDate,
        previousStartDate,
      }),
    "employees.end_date_changed": ({ employeeId, endDate, previousEndDate }) =>
      ensureAllowances(dependencies, [employeeId], {
        kind: "END_DATE_CHANGED",
        ref: endDate,
        previousEndDate,
      }),
    "employees.working_pattern_changed": ({ employeeIds, from }) =>
      ensureAllowances(dependencies, employeeIds, { kind: "WORKING_PATTERN_CHANGED", ref: from }),
    "employees.terms_changed": ({ employeeIds, from }) =>
      ensureAllowances(dependencies, employeeIds, { kind: "TERMS_CHANGED", ref: from }),
  };
}

async function ensureAllowances(
  { timeOff, transact, logger }: AllowanceEventDependencies,
  employeeIds: readonly string[],
  cause: AllowanceCause,
): Promise<void> {
  const log = { causeKind: cause.kind, employeeIds, employeeCount: employeeIds.length };
  try {
    const ensured = await transact((tx) =>
      timeOff.ensureAllowances(PrincipalSecurityContext.system(), tx, { employeeIds, cause }),
    );
    logger.info({ ...log, ...ensured }, "Ensured allowances");
  } catch (error) {
    // The employee change already committed; include the run's cause in the failure log.
    logger.error({ ...log, err: error }, "Could not ensure allowances");
  }
}
