import type { Employees } from "@broccoli/sdk/employees";
import { defineModule, type ModuleDependencies } from "@broccoli/sdk/module";
import type { Records } from "@broccoli/sdk/records";
import type { ModulePermissions } from "@broccoli/sdk/security";

import {
  boardPage,
  dispatchProcess,
  fleetReset,
  jobActions,
  jobPage,
  jobUpdated,
  journeyPage,
  journeyProcess,
  jobRecordType,
  reassignPage,
  serviceRequestActions,
  serviceRequestPage,
  serviceRequestProcess,
  setJobStatus,
  truckRecordType,
} from "./app";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- the package's own manifest, outside its source folders.
import manifest from "../broccoli-module.json" with { type: "json" };
import { fleetMigrations } from "./migrations";

// Public values.
export { jobRecordType, truckRecordType } from "./app";
export { fleetMigrations } from "./migrations";

/** The module's id, which namespaces its record types, permission objects, grants and profiles. */
const FLEET = manifest.id;

/**
 * The fleet: trucks and the jobs drivers drive, in the module's own tables, which screens list and
 * read through the record port. A driver reads their own jobs; a dispatcher reads every job and
 * truck and adds and reassigns jobs, as an admin does through the grants admins get on every module
 * object. Dispatch, in the app menu, shows the day's jobs and reassigns a job's driver; a job's
 * driver gets its journey as a task, which they finish from their phone.
 */
export const fleetModule = defineModule({
  id: FLEET,
  version: manifest.version,
  sdkRange: manifest.sdk,
  dependsOn: manifest.dependsOn,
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
    processes: [dispatchProcess, journeyProcess, serviceRequestProcess],
    processActions: {
      ...jobActions(employees, records),
      "acme.fleet.setJobStatus": setJobStatus(records),
      ...serviceRequestActions(records),
    },
    triggeringEvents: { "acme.fleet.job_updated": jobUpdated },
    pages: [boardPage, jobPage, reassignPage, journeyPage, serviceRequestPage],
  }),
});

/** The package's server entry: the module and its migrations, as a server composes them. */
export default { definition: fleetModule, migrations: fleetMigrations };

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
