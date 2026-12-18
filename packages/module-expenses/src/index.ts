import type { PerRequest } from "@getbroccoli/sdk/graphql";
import type { CompanyCurrency } from "@getbroccoli/sdk/money";
import { defineModule, type ModuleDependencies } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";
import type { ModulePermissions } from "@getbroccoli/sdk/security";

// eslint-disable-next-line broccoliImports/import-rules -- the package's own metadata, outside its source folders.
import packageJson from "../package.json" with { type: "json" };

import {
  createCategoryService,
  createClaimService,
  createExpenseService,
  EXPENSE,
  EXPENSE_RECORD_TYPE,
  expenseRecordType,
  MANAGE_SETTINGS,
} from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { expensesMigrations } from "./migrations";

const EXPENSES = "expenses";

/** Who may do what with expenses: everyone their own, claims included; admins the categories. */
export const expensesPermissions: ModulePermissions = {
  operations: [
    {
      key: MANAGE_SETTINGS,
      label: "Expenses settings",
      description: "Change the expense categories.",
    },
  ],
  grants: {
    EMPLOYEE: [
      {
        key: `${EXPENSE}.manage.unshared`,
        object: EXPENSE,
        actions: ["create", "read", "update", "delete"],
        scope: "self",
        onlyRecords: { shared: ["false"] },
      },
      {
        key: `${EXPENSE}.manage.own`,
        object: EXPENSE,
        actions: ["read", "update", "delete"],
        scope: "self",
      },
    ],
  },
};

/** What expenses takes from Broccoli. */
type ExpensesModuleDependencies = Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  records: Records;
  companyCurrency: CompanyCurrency;
  perRequest: PerRequest;
  /** Reads an SDL file next to the module's code, such as its GraphQL schema. */
  readSdl: (moduleUrl: string, path: string) => string;
};

/** Expenses: people record what they paid for, split into lines with VAT, and claim it back. */
export const expensesModule = defineModule({
  id: EXPENSES,
  version: "0.1.0",
  sdkRange: packageJson.peerDependencies["@getbroccoli/sdk"],
  dependsOn: ["employees", "records"],
  create: ({ readSdl, perRequest, ...dependencies }: ExpensesModuleDependencies) => ({
    name: EXPENSES,
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql"),
    resolvers: createResolvers({
      categories: createCategoryService(dependencies),
      expenses: createExpenseService(dependencies),
      claims: createClaimService(dependencies),
      perRequest,
    }),
    recordTypes: { [EXPENSE_RECORD_TYPE]: expenseRecordType(dependencies.orm) },
    permissions: expensesPermissions,
    historyCauses: {
      [`${EXPENSES}.claimed`]: "Claimed",
      [`${EXPENSES}.withdrawn`]: "Claim withdrawn",
    },
  }),
});
