import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { ormOf, type Tx } from "@getbroccoli/sdk/db";

/**
 * Which modules had their package demo part filled; kept in the sandbox's own database through the
 * sandbox journal, so each module's fill runs once per database. Its file name keeps it out of
 * core's drizzle-kit schema.
 */
export const sandboxPackageDemo = pgTable("sandbox_package_demo", {
  moduleId: text("module_id").primaryKey(),
  filledAt: timestamp("filled_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Claims these modules' one demo fill, each with an insert that leaves a row already there; returns
 * the modules this call won, whose demo parts are the only ones to run.
 */
export async function claimPackageDemo(tx: Tx, moduleIds: readonly string[]): Promise<Set<string>> {
  const claimed = [...new Set(moduleIds)];
  if (claimed.length === 0) return new Set();
  const rows = await ormOf(tx)
    .insert(sandboxPackageDemo)
    .values(claimed.map((moduleId) => ({ moduleId })))
    .onConflictDoNothing()
    .returning({ moduleId: sandboxPackageDemo.moduleId });
  return new Set(rows.map(({ moduleId }) => moduleId));
}
