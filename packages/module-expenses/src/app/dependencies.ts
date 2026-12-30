import type { Approvals } from "@getbroccoli/sdk/approvals";
import type { BankAccounts } from "@getbroccoli/sdk/bankAccounts";
import type { DrivingDistances } from "@getbroccoli/sdk/drivingDistances";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { ExchangeRates } from "@getbroccoli/sdk/exchangeRates";
import type { Files } from "@getbroccoli/sdk/files";
import type { CompanyCurrency } from "@getbroccoli/sdk/money";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { Notifications } from "@getbroccoli/sdk/notifications";
import type { Records } from "@getbroccoli/sdk/records";
import type { Tasks } from "@getbroccoli/sdk/tasks";

/** What the expenses services run on. */
export type ExpensesDependencies = Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  records: Records;
  companyCurrency: CompanyCurrency;
  approvals: Approvals;
  employees: Employees;
  bankAccounts: BankAccounts;
  notifications: Notifications;
  exchangeRates: ExchangeRates;
  drivingDistances: DrivingDistances;
  files: Files;
  tasks: Tasks;
};
