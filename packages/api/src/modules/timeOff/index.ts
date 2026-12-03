import { readFileSync } from "node:fs";
import type { Orm } from "@broccoli/sdk/db";
import { readSdl } from "@broccoli/sdk/graphql";
import type { ModuleDependencies } from "@broccoli/sdk/module";

import type { ApprovalService } from "../../core/approvals";
import type { TaskService } from "../../core/tasks";
import type { BankHolidayService } from "../bankHolidays";
import {
  allowanceEventHandlers,
  createAllowanceService,
  createBookTimeOffService,
  createOwnTimeOffRulesService,
  createTimeOffPolicyService,
  createTimeOffRequestService,
  createWhosOutService,
  ensureAllowancesJob,
  refuseBookingsWithoutRules,
  timeOffAppParts,
  timeOffRecordType,
  type TimeOffSetupService,
  type TimeOffService,
} from "./app";
import { createTermsPartAdapter } from "./adapters";
import { createEmployeeReadService } from "../employees";
import { createResolvers } from "./graphql";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";

// Public values.
export { leaveAgentTools } from "./agent/leaveTools";
export { createMcpLeaveToolService } from "./agent/leaveToolService";
export { createTermsPartAdapter } from "./adapters";
export {
  createAllowanceService,
  createBookTimeOffService,
  createOwnTimeOffRulesService,
  createTimeOffPolicyService,
  createTimeOffRequestService,
  createTimeOffSetupService,
  createTimeOffService,
  createWhosOutService,
  timeOffRecordType,
} from "./app";

// Public types.
export type {
  BookingPreview,
  BookTimeOffService,
  EmployeeTimeOffType,
  EnsuredAllowances,
  OwnTimeOffInput,
  OwnTimeOffMode,
  TimeOffPolicyService,
  TimeOffRequestService,
  TimeOffService,
  TurnedOnTimeOff,
} from "./app";
export type { AllowanceCause, StandardLeavePolicyKey } from "./domain";

/**
 * What time off adds to the modules it extends: setup, the demo company, a workspace reset, the
 * record types processes run on, and employment terms.
 */
export function timeOffParts({ orm, timeOff }: { orm: Orm; timeOff: TimeOffService }) {
  return {
    ...timeOffAppParts(timeOff),
    recordTypes: { time_off: timeOffRecordType(orm) },
    termsPart: createTermsPartAdapter({ orm, timeOff }),
  };
}

/**
 * Time off: turning time off on, which policies terms get, booking and requesting it, and keeping
 * each person's allowances as they change and every day.
 */
export function timeOffModule({
  timeOff,
  timeOffSetup,
  bankHolidays,
  approvals,
  tasks,
  ...dependencies
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  timeOff: TimeOffService;
  timeOffSetup: TimeOffSetupService;
  bankHolidays: BankHolidayService;
  approvals: ApprovalService;
  tasks: TaskService;
}): BuiltInModuleManifest {
  const requests = createTimeOffRequestService({
    ...dependencies,
    timeOff,
    bankHolidays,
    approvals,
  });
  const refuseBookings = refuseBookingsWithoutRules({
    employeeReads: createEmployeeReadService(dependencies),
    logger: dependencies.logger,
  });
  return {
    name: "timeOff",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers({
      timeOff,
      timeOffSetup,
      policies: createTimeOffPolicyService({ ...dependencies, timeOff }),
      booking: createBookTimeOffService({ ...dependencies, timeOff, bankHolidays, approvals }),
      whosOut: createWhosOutService({ ...dependencies, bankHolidays }),
      ownRules: {
        ownRules: createOwnTimeOffRulesService({ ...dependencies, timeOff }),
        employees: createEmployeeReadService(dependencies),
      },
      allowances: createAllowanceService(dependencies),
      requests,
      tasks,
    }),
    // The decision on requested time off commits with the approval that decided it, and a terms
    // change only when nobody's booked time off loses its rules.
    eventsBeforeCommit: async (tx, events) => {
      await requests.finishApprovals(tx, events);
      await refuseBookings(tx, events);
    },
    recordTypes: { time_off: timeOffRecordType(dependencies.orm) },
    events: {
      ...allowanceEventHandlers({ timeOff, ...dependencies }),
      // Logged once the decision commits, with identifiers only.
      "timeOff.request_decided": (decided) =>
        Promise.resolve(dependencies.logger.info(decided, "Decided time off request")),
      "timeOff.time_off_turned_on": (turnedOn) =>
        Promise.resolve(dependencies.logger.info(turnedOn, "Turned time off on")),
    },
    jobs: ensureAllowancesJob({ timeOff, ...dependencies }),
  };
}
