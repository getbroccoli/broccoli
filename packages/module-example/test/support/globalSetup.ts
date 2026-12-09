import { migratedRun } from "@getbroccoli/api/testing/globalSetup";

import { exampleMigrations, exampleModule } from "../../src";

// Every test database of the run starts from core's and the example's migrations.
export default migratedRun([{ moduleId: exampleModule.id, journal: exampleMigrations }]);
