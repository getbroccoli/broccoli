import { migratedRun } from "@broccoli/api/testing/globalSetup";

import { timeOffMigrations } from "../../src";

// Every test database of the run starts from core's and time off's migrations.
export default migratedRun([timeOffMigrations]);
