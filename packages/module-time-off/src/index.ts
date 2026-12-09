import type { PerRequest } from "@getbroccoli/sdk/graphql";
import {
  defineModule,
  type ModuleDependencies,
  type ModuleManifest,
} from "@getbroccoli/sdk/module";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { BankHolidays } from "@getbroccoli/sdk/bankHolidays";
import type { Approvals } from "@getbroccoli/sdk/approvals";
import type { Tasks } from "@getbroccoli/sdk/tasks";
import type { Records, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { Decisions } from "@getbroccoli/sdk/ai";
import type { ModulePermissions } from "@getbroccoli/sdk/security";

// eslint-disable-next-line boundaries/no-unknown-dependencies -- the package's own metadata, outside its source folders.
import packageJson from "../package.json" with { type: "json" };

import {
  allowanceEventHandlers,
  createAllowanceService,
  createBookTimeOffService,
  createOwnTimeOffRulesService,
  createTimeOffPolicyService,
  createTimeOffRequestService,
  createTimeOffService,
  createTimeOffSetupService,
  createWhosOutService,
  ensureAllowancesJob,
  refuseBookingsWithoutRules,
  timeOffAppParts,
  timeOffRecordType,
  type TimeOffSetupService,
  type TimeOffService,
} from "./app";
import { createTermsPartAdapter } from "./adapters";
import { leaveAgentTools } from "./agent/leaveTools";
import { createResolvers } from "./graphql";

// Public values.
export { createMcpLeaveToolService } from "./agent/leaveToolService";
export { createTermsPartAdapter } from "./adapters";
export { timeOffMigrations } from "./migrations";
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

const TIME_OFF = "timeOff";

/** What time off declares about permissions: the operation its settings need. */
export const timeOffPermissions: ModulePermissions = {
  operations: [
    {
      key: `${TIME_OFF}.MANAGE_SETTINGS`,
      label: "Time off settings",
      description: "Change time off types, policies and a person's own time off rules.",
    },
  ],
};

/** What time off takes from Broccoli: the core's services, its hosts' handles and AI decisions for setup. */
type TimeOffDependencies = Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  employees: Employees;
  bankHolidays: BankHolidays;
  approvals: Approvals;
  tasks: Tasks;
  records: Records;
  decisions: Decisions;
  perRequest: PerRequest;
  /** Reads an SDL file next to the module's code, such as its GraphQL schema. */
  readSdl: (moduleUrl: string, path: string) => string;
};

/**
 * Time off: turning time off on, which policies terms get, booking and requesting it, and keeping
 * each person's allowances as they change and every day; with what it adds to the modules it extends.
 */
export const timeOffModule = defineModule({
  id: TIME_OFF,
  version: "0.1.0",
  sdkRange: packageJson.peerDependencies["@getbroccoli/sdk"],
  dependsOn: ["employees", "bankHolidays", "approvals", "tasks", "records"],
  create: ({ decisions, readSdl, ...dependencies }: TimeOffDependencies) => {
    const timeOff = createTimeOffService(dependencies);
    return {
      name: TIME_OFF,
      typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql"),
      ...timeOffManifest({
        ...dependencies,
        timeOff,
        timeOffSetup: createTimeOffSetupService({ ...dependencies, decisions }),
      }),
      parts: {
        ...timeOffParts({ ...dependencies, timeOff }),
        agentTools: leaveAgentTools({ ...dependencies, timeOff }),
      },
    };
  },
});

/** What time off adds to finishing setup, the demo company, a workspace reset and employment terms. */
export function timeOffParts({
  timeOff,
  employees,
  records,
}: {
  timeOff: TimeOffService;
  employees: Employees;
  records: Records;
}) {
  return {
    ...timeOffAppParts(timeOff),
    termsPart: createTermsPartAdapter({ timeOff, employees, records }),
  };
}

/** Time off's resolvers, events and jobs, on the time off service `create` builds. */
export function timeOffManifest({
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
}): Omit<ModuleManifest, "name"> & { recordTypes: RecordTypeRegistry } {
  const requests = createTimeOffRequestService({
    ...dependencies,
    timeOff,
    bankHolidays,
    approvals,
  });
  const refuseBookings = refuseBookingsWithoutRules(dependencies);
  return {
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
    permissions: timeOffPermissions,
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
export { timeOffSandboxSeed } from "./db";
