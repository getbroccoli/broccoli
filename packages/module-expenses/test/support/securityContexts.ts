import { assembledContexts, registerTestModule } from "@getbroccoli/api/testing";

import { expensesModule, expensesPermissions } from "../../src";
import { CLAIM, EXPENSE, SHARED_VALUES } from "../../src/app";

/** Expenses as the server registers it: its grants narrow the expense by its `shared` property. */
const EXPENSES = {
  id: expensesModule.id,
  permissions: expensesPermissions,
  objects: [EXPENSE, CLAIM],
  properties: { [EXPENSE]: { name: "shared", values: SHARED_VALUES } },
};

registerTestModule(EXPENSES);

/** The build's admin with the declared expenses operation, as the server assembles them. */
export const { ADMIN } = assembledContexts([EXPENSES]);
