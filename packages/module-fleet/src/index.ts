import type { Employees } from "@broccoli/sdk/employees";
import { defineModule, type ModuleDependencies, SDK_VERSION } from "@broccoli/sdk/module";
import type { Records } from "@broccoli/sdk/records";
import type { ModuleGrant } from "@broccoli/sdk/security";

import { fleetReset, jobRecordType, truckRecordType } from "./app";

// Public values.
export { jobRecordType, truckRecordType } from "./app";
export { fleetMigrations } from "./migrations";

/** The module's id, which namespaces its record types, permission objects and grants. */
const FLEET = "acme.fleet";

/**
 * The fleet: trucks and the jobs drivers drive, in the module's own tables, which screens list and
 * read through the record port. A driver reads their own jobs; an admin reads every job and truck.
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
    grants: FLEET_GRANTS,
    parts: { reset: fleetReset(records) },
  }),
});

const FLEET_GRANTS: ModuleGrant[] = [
  {
    profile: "EMPLOYEE",
    key: "acme.fleet.job.read.self",
    object: "acme.fleet.job",
    actions: ["read"],
    scope: "self",
  },
  {
    profile: "ADMIN",
    key: "acme.fleet.job.read.all",
    object: "acme.fleet.job",
    actions: ["read"],
    scope: "all",
  },
  {
    profile: "ADMIN",
    key: "acme.fleet.truck.read.all",
    object: "acme.fleet.truck",
    actions: ["read"],
    scope: "all",
  },
];
