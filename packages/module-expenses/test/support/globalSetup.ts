import { migratedRun } from "@getbroccoli/api/testing/globalSetup";

import { expensesMigrations, expensesModule } from "../../src";

// Every test database of the run starts from core's and Expenses' migrations.
export default migratedRun([{ moduleId: expensesModule.id, journal: expensesMigrations }]);
