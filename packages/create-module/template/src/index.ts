import "./registrations";

import { defineModule, type ModuleDependencies } from "@getbroccoli/sdk/module";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { ModuleGrant } from "@getbroccoli/sdk/security";

import manifest from "../broccoli-module.json" with { type: "json" };
import { assignSpace, spaceAssigned } from "./assignSpace";
import { confirmSpacePage, confirmSpaceProcess } from "./confirmSpace";
import { parkingDemo } from "./demo";
import { parkingMigrations } from "./migrations";
import { parkingPages } from "./parkingPages";
import { PARKING_SPACE, PARKING_SPACE_TYPE, parkingSpaceRecordType } from "./parkingRecordType";
import { spaceProblemEmail } from "./spaceProblemEmail";
import { spacesAgentTool } from "./spacesAgentTool";

/** Everyone reads the spaces; admins and the owner change them through their automatic grants. */
const parkingGrants = [
  {
    profile: "EMPLOYEE",
    key: "acme.parking.space.read.all",
    object: PARKING_SPACE,
    actions: ["read"],
    scope: "all",
  },
] satisfies readonly ModuleGrant[];

/** What the module takes from Broccoli: only the handles it uses. */
type ParkingDependencies = Pick<ModuleDependencies, "orm"> & { employees: Employees };

/** Parking: spaces, their pages, the holder's confirmation, its email, an agent tool and demo rows. */
export const parkingModule = defineModule({
  id: manifest.id,
  version: manifest.version,
  sdkRange: manifest.sdk,
  dependsOn: manifest.dependsOn,
  create: ({ orm, employees }: ParkingDependencies) => ({
    name: manifest.id,
    recordTypes: { [PARKING_SPACE_TYPE]: parkingSpaceRecordType(orm) },
    grants: parkingGrants,
    appPages: parkingPages,
    pageActions: assignSpace(employees),
    triggeringEvents: { "acme.parking.space_assigned": spaceAssigned },
    processes: [confirmSpaceProcess],
    pages: [confirmSpacePage],
    emailTemplates: { "acme.parking.space_problem": spaceProblemEmail(orm, employees) },
    parts: { demo: parkingDemo, agentTools: spacesAgentTool(orm) },
  }),
});

/** The package's server entry: the module and its migrations, as Broccoli composes them. */
export default { definition: parkingModule, migrations: parkingMigrations };
