import { readFileSync } from "node:fs";
import type { Orm } from "@broccoli/sdk/db";
import { readSdl } from "@broccoli/sdk/graphql";
import type { PerRequest } from "@broccoli/sdk/graphql";
import type { ModuleDependencies, ModuleManifest } from "@broccoli/sdk/module";
import type { Employees } from "@broccoli/sdk/employees";
import type { BankHolidays } from "@broccoli/sdk/bankHolidays";
import type { Approvals } from "@broccoli/sdk/approvals";
import type { Tasks } from "@broccoli/sdk/tasks";
import type { Records, RecordTypeRegistry } from "@broccoli/sdk/records";

import type { Resolvers } from "../../resolvers.gen";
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
import { createResolvers } from "./graphql";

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
  TurnOnTimeOffInput,
} from "./app";
export type { AllowanceCause, StandardLeavePolicyKey } from "./domain";

/**
 * What time off adds to the modules it extends: setup, the demo company, a workspace reset, the
 * record types processes run on, and employment terms.
 */
export function timeOffParts({
  orm,
  timeOff,
  employees,
  records,
}: {
  orm: Orm;
  timeOff: TimeOffService;
  employees: Employees;
  records: Records;
}) {
  return {
    ...timeOffAppParts(timeOff),
    recordTypes: { time_off: timeOffRecordType(orm) },
    termsPart: createTermsPartAdapter({ timeOff, employees, records }),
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
  perRequest,
  ...dependencies
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  employees: Employees;
  records: Records;
  timeOff: TimeOffService;
  timeOffSetup: TimeOffSetupService;
  bankHolidays: BankHolidays;
  approvals: Approvals;
  tasks: Tasks;
  perRequest: PerRequest;
}): ModuleManifest & { resolvers: Resolvers; recordTypes: RecordTypeRegistry } {
  const requests = createTimeOffRequestService({
    ...dependencies,
    timeOff,
    bankHolidays,
    approvals,
  });
  const refuseBookings = refuseBookingsWithoutRules(dependencies);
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
        employees: dependencies.employees,
      },
      allowances: createAllowanceService(dependencies),
      requests,
      tasks,
      perRequest,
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
