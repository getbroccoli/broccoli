import { assembledContexts, registerTestModule } from "@getbroccoli/api/testing";

import { expensesModule, expensesPermissions } from "../../src";
import { CLAIM, EXPENSE, PERSON_FIELDS, SHARED_VALUES } from "../../src/app";

/**
 * Expenses as the server registers it: its grants narrow the expense by its `shared` property and
 * name its fields on people.
 */
const EXPENSES = {
  id: expensesModule.id,
  permissions: expensesPermissions,
  objects: [EXPENSE, CLAIM],
  properties: { [EXPENSE]: { name: "shared", values: SHARED_VALUES } },
  fields: PERSON_FIELDS.map(({ id, sensitive = false }) => ({
    id,
    module: expensesModule.id,
    object: "employee" as const,
    sensitive,
  })),
};

registerTestModule(EXPENSES);

/** The build's admin with the declared expenses operation, as the server assembles them. */
export const { ADMIN } = assembledContexts([EXPENSES]);
