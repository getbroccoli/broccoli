import type { Approvals } from "@getbroccoli/sdk/approvals";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { CompanyCurrency } from "@getbroccoli/sdk/money";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

/** What the expenses services run on. */
export type ExpensesDependencies = Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  records: Records;
  companyCurrency: CompanyCurrency;
  approvals: Approvals;
  employees: Employees;
};
