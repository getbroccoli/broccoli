import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { ormOf, type Tx } from "@getbroccoli/sdk/db";

/**
 * Which sample-data keys a sandbox database has filled; kept in the sandbox's own database through
 * the sandbox journal, so each key's fill runs once per database. A key is the module's journal
 * table, which a copy of live already holds, or the module's id. Its file name keeps it out of
 * core's drizzle-kit schema.
 */
export const sandboxPackageDemo = pgTable("sandbox_package_demo", {
  module: text("module").primaryKey(),
  filledAt: timestamp("filled_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Claims these keys' one demo fill, each with an insert that leaves a row already there; returns
 * the keys this call won, whose demo parts are the only ones to run.
 */
export async function claimPackageDemo(tx: Tx, keys: readonly string[]): Promise<Set<string>> {
  const claimed = [...new Set(keys)];
  if (claimed.length === 0) return new Set();
  const rows = await ormOf(tx)
    .insert(sandboxPackageDemo)
    .values(claimed.map((module) => ({ module })))
    .onConflictDoNothing()
    .returning({ module: sandboxPackageDemo.module });
  return new Set(rows.map(({ module }) => module));
}
