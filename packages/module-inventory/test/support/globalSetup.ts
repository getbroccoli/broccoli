import { migratedRun } from "@getbroccoli/api/testing/globalSetup";

import { inventoryMigrations, inventoryModule } from "../../src";

// Every test database of the run starts from core's and Inventory's migrations.
export default migratedRun([{ moduleId: inventoryModule.id, journal: inventoryMigrations }]);
