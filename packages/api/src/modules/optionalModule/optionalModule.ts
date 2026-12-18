import type { Decisions } from "@getbroccoli/sdk/ai";
import type { Approvals } from "@getbroccoli/sdk/approvals";
import type { BankAccounts } from "@getbroccoli/sdk/bankAccounts";
import type { BankHolidays } from "@getbroccoli/sdk/bankHolidays";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { ExchangeRates } from "@getbroccoli/sdk/exchangeRates";
import type { Files } from "@getbroccoli/sdk/files";
import type { CompanyCurrency } from "@getbroccoli/sdk/money";
import type { Notifications } from "@getbroccoli/sdk/notifications";
import type { PerRequest } from "@getbroccoli/sdk/graphql";
import type {
  ModuleContribution,
  ModuleDefinition,
  ModuleDependencies,
  ModuleOptionsReader,
} from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";
import type { Tasks } from "@getbroccoli/sdk/tasks";

import type { MigrationJournal } from "../../core/db";
import type { PackageWeb } from "../../core/moduleManifest";

/** A module a build may leave out, as the server lists it. */
export interface OptionalModule {
  definition: ModuleDefinition<OptionalModuleDependencies, ModuleContribution>;
  /** Its own migrations, applied after core's; a module without tables has none. */
  migrations?: MigrationJournal;
  /** A module package's browser side; built-in modules have none. */
  web?: PackageWeb;
}

/** What an optional module's `create` may take: the core's services and its hosts' handles. */
export type OptionalModuleDependencies = ModuleDependencies & {
  employees: Employees;
  /** Saved UK account digits the caller may read. */
  bankAccounts: BankAccounts;
  bankHolidays: BankHolidays;
  companyCurrency: CompanyCurrency;
  approvals: Approvals;
  tasks: Tasks;
  records: Records;
  /** Queues a module's own email. Filled once the modules' templates exist. */
  notifications: Notifications;
  files: Files;
  exchangeRates: ExchangeRates;
  decisions: Decisions;
  perRequest: PerRequest;
  /** Its own options, which admins change in Settings. */
  options: ModuleOptionsReader;
  /** Reads an SDL file next to the module's code, such as its GraphQL schema. */
  readSdl: (moduleUrl: string, path: string) => string;
};
