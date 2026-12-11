import "./registrations";

import type { Logger } from "@getbroccoli/sdk";
import {
  defineModule,
  type ModuleContribution,
  type ModuleDependencies,
} from "@getbroccoli/sdk/module";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { Records } from "@getbroccoli/sdk/records";
import type { ModuleGrant } from "@getbroccoli/sdk/security";

import manifest from "../broccoli-module.json" with { type: "json" };
import { assignSpace, spaceAssigned } from "./assignSpace";
import { bookSpace } from "./bookSpace";
import { confirmSpacePage, confirmSpaceProcess } from "./confirmSpace";
import { parkingDemo } from "./demo";
import { parkingMigrations } from "./migrations";
import { PARKING_BOOKING_TYPE, parkingBookingRecordType } from "./parkingBookingRecordType";
import {
  PARKING_RULES,
  PARKING_RULES_TYPE,
  parkingRulesRecordType,
} from "./parkingRulesRecordType";
import { PARKING_SPACE, PARKING_SPACE_TYPE, parkingSpaceRecordType } from "./parkingRecordType";
import { rulesPage } from "./rulesPage";
import { saveRules } from "./saveRules";
import { spaceActions } from "./spaceActions";
import { spaceProblemEmail } from "./spaceProblemEmail";
import { spacesAgentTool } from "./spacesAgentTool";
import { spacesPages } from "./spacesPages";

/** Everyone reads the spaces, which a space's bookings follow, and the rules; admins and the owner change them through their automatic grants. */
const parkingGrants = [
  {
    profile: "EMPLOYEE",
    key: "acme.parking.space.read.all",
    object: PARKING_SPACE,
    actions: ["read"],
    scope: "all",
  },
  {
    profile: "EMPLOYEE",
    key: "acme.parking.rules.read.all",
    object: PARKING_RULES,
    actions: ["read"],
    scope: "all",
  },
] satisfies readonly ModuleGrant[];

/** What the module takes from Broccoli: only the handles it uses. */
type ParkingDependencies = Pick<ModuleDependencies, "orm"> & {
  employees: Employees;
  records: Records;
  logger?: Logger;
};

/** Parking: spaces, their bookings, the module's rules, its three pages, the holder's confirmation, its email, an agent tool and demo rows. */
export const parkingModule = defineModule({
  id: manifest.id,
  version: manifest.version,
  sdkRange: manifest.sdk,
  dependsOn: manifest.dependsOn,
  create: ({ orm, employees, records, logger }: ParkingDependencies): ModuleContribution => ({
    name: manifest.id,
    recordTypes: {
      [PARKING_SPACE_TYPE]: parkingSpaceRecordType(orm),
      [PARKING_BOOKING_TYPE]: parkingBookingRecordType(orm),
      [PARKING_RULES_TYPE]: parkingRulesRecordType(orm),
    },
    grants: parkingGrants,
    appPages: [...spacesPages, rulesPage],
    pageActions: {
      ...assignSpace(employees, records),
      ...spaceActions(records, logger),
      ...bookSpace(records, logger),
      ...saveRules(logger),
    },
    triggeringEvents: { "acme.parking.space_assigned": spaceAssigned },
    processes: [confirmSpaceProcess],
    pages: [confirmSpacePage],
    emailTemplates: { "acme.parking.space_problem": spaceProblemEmail(orm, employees) },
    parts: { demo: parkingDemo, agentTools: spacesAgentTool(orm) },
  }),
});

/** The package's server entry: the module and its migrations, as Broccoli composes them. */
export default { definition: parkingModule, migrations: parkingMigrations };
