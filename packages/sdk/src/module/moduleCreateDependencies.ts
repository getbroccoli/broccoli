import type { Decisions } from "../ai";
import type { Approvals } from "../approvals";
import type { BankAccounts } from "../bankAccounts";
import type { BankHolidays } from "../bankHolidays";
import type { DrivingDistances } from "../drivingDistances";
import type { Employees } from "../employees";
import type { ExchangeRates } from "../exchangeRates";
import type { Files } from "../files";
import type { PerRequest } from "../graphql";
import type { CompanyCurrency } from "../money";
import type { Notifications } from "../notifications";
import type { Records } from "../records";
import type { Tasks } from "../tasks";

import type { ModuleDependencies } from "./moduleManifest";
import type { ModuleOptionsReader } from "./moduleOptions";

/** The core services and host handles Broccoli passes to a module's `create`. */
export interface ModuleCreateDependencies extends ModuleDependencies {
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
  drivingDistances: DrivingDistances;
  decisions: Decisions;
  perRequest: PerRequest;
  /** Its own options, which admins change in Settings. */
  options: ModuleOptionsReader;
  /** Reads an SDL file next to the module's code, such as its GraphQL schema. */
  readSdl: (moduleUrl: string, path: string) => string;
}
