import { migratedRun } from "@broccoli/api/testing/globalSetup";

import { fleetMigrations, fleetModule } from "../../src";

// Every test database of the run starts from core's and the fleet's migrations.
export default migratedRun([{ moduleId: fleetModule.id, journal: fleetMigrations }]);
