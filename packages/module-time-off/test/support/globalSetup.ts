import { migratedRun } from "@getbroccoli/api/testing/globalSetup";

import { timeOffMigrations, timeOffModule } from "../../src";

// Every test database of the run starts from core's and time off's migrations.
export default migratedRun([{ moduleId: timeOffModule.id, journal: timeOffMigrations }]);
