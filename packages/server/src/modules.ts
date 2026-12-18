import type { OptionalModule } from "@getbroccoli/api";
import { expensesMigrations, expensesModule } from "@getbroccoli/module-expenses";
import { timeOffMigrations, timeOffModule } from "@getbroccoli/module-time-off";

/** The built-in modules a test start may leave out; expenses is in unless left out by name. */
export interface EnabledModules {
  timeOff: boolean;
  expenses?: boolean;
}

/** The built-in optional modules, in the order they start; an admin turns them off at runtime. */
export function optionalModules(enabled: EnabledModules = { timeOff: true }): OptionalModule[] {
  return [
    ...(enabled.timeOff ? [{ definition: timeOffModule, migrations: timeOffMigrations }] : []),
    ...(enabled.expenses === false
      ? []
      : [{ definition: expensesModule, migrations: expensesMigrations }]),
  ];
}
