import type { Employees } from "@broccoli/sdk/employees";
import { defineModule, type ModuleDependencies, SDK_VERSION } from "@broccoli/sdk/module";
import type { Records } from "@broccoli/sdk/records";
import type { ModulePermissions } from "@broccoli/sdk/security";

import {
  boardPage,
  dispatchProcess,
  fleetReset,
  jobActions,
  jobPage,
  jobRecordType,
  reassignPage,
  truckRecordType,
} from "./app";

// Public values.
export { jobRecordType, truckRecordType } from "./app";
export { fleetMigrations } from "./migrations";

/** The module's id, which namespaces its record types, permission objects, grants and profiles. */
const FLEET = "acme.fleet";

/**
 * The fleet: trucks and the jobs drivers drive, in the module's own tables, which screens list and
 * read through the record port. A driver reads their own jobs; a dispatcher reads every job and
 * truck and adds and reassigns jobs, as an admin does through the grants admins get on every module
 * object. Dispatch, in the app menu, shows the day's jobs and reassigns a job's driver.
 */
export const fleetModule = defineModule({
  id: FLEET,
  version: "0.1.0",
  sdkRange: SDK_VERSION,
  dependsOn: [],
  create: ({
    orm,
    employees,
    records,
  }: Pick<ModuleDependencies, "orm"> & { employees: Employees; records: Records }) => ({
    name: FLEET,
    recordTypes: {
      "acme.fleet.Truck": truckRecordType(orm),
      "acme.fleet.Job": jobRecordType(orm, employees),
    },
    permissions: FLEET_PERMISSIONS,
    parts: { reset: fleetReset(records) },
    processes: [dispatchProcess],
    processActions: jobActions(employees, records),
    pages: [boardPage, jobPage, reassignPage],
  }),
});

const FLEET_PERMISSIONS: ModulePermissions = {
  grants: {
    EMPLOYEE: [
      {
        key: "acme.fleet.job.read.self",
        object: "acme.fleet.job",
        actions: ["read"],
        scope: "self",
      },
    ],
  },
  profiles: [
    {
      key: "acme.fleet.DISPATCHER",
      label: "Dispatcher",
      description: "Plans every truck's jobs.",
      grants: [
        {
          key: "acme.fleet.job.read.all",
          object: "acme.fleet.job",
          actions: ["read"],
          scope: "all",
        },
        {
          key: "acme.fleet.job.write.all",
          object: "acme.fleet.job",
          actions: ["create", "update"],
          scope: "all",
          fields: ["driver"],
        },
        {
          key: "acme.fleet.truck.read.all",
          object: "acme.fleet.truck",
          actions: ["read"],
          scope: "all",
        },
      ],
    },
  ],
};
