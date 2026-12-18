import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import { type OrderedModule, startOrder } from "../../core/moduleManifest";
import type { OptionalModuleDependencies } from "./optionalModule";

/** Modules built into the API that an optional module can name as a dependency. */
export type BuiltInOptionalDependencies = Pick<
  OptionalModuleDependencies,
  "employees" | "bankHolidays" | "approvals" | "tasks" | "records"
>;

const builtIns = {
  employees: true,
  bankHolidays: true,
  approvals: true,
  tasks: true,
  records: true,
} satisfies Record<keyof BuiltInOptionalDependencies, true>;

const otherHandles = {
  dataDir: true,
  orm: true,
  transact: true,
  logger: true,
  secretBox: true,
  jobs: true,
  files: true,
  exchangeRates: true,
  decisions: true,
  companyCurrency: true,
  bankAccounts: true,
  notifications: true,
  perRequest: true,
  options: true,
  readSdl: true,
} satisfies Record<
  | keyof ModuleDependencies
  | Exclude<
      keyof OptionalModuleDependencies,
      keyof ModuleDependencies | keyof BuiltInOptionalDependencies
    >,
  true
>;

/** Ids no module may take: `custom` names the fields admins add in Settings. */
const reservedIds = ["custom"];

/** Uses the same order and reserved handles for trusted migration and application composition. */
export function orderOptionalModules<Module extends OrderedModule>(modules: readonly Module[]) {
  const builtInIds = Object.keys(builtIns);
  return startOrder(
    modules,
    [...Object.keys(otherHandles), ...builtInIds, ...reservedIds],
    builtInIds,
  );
}
