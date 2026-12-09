import { boolean, pgTable, timestamp } from "drizzle-orm/pg-core";
import { ormOf, type Tx } from "@getbroccoli/sdk/db";

/**
 * Whether a sandbox database had the package demo parts filled; kept in the sandbox's own database
 * through the sandbox journal, so the fill runs once per database. Its file name keeps it out of
 * core's drizzle-kit schema.
 */
export const sandboxPackageDemo = pgTable("sandbox_package_demo", {
  id: boolean("id").primaryKey().default(true),
  filledAt: timestamp("filled_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Claims the sandbox database's one demo fill with a single insert and returns whether this call won;
 * the single row makes a later claim lose.
 */
export async function claimPackageDemo(tx: Tx): Promise<boolean> {
  const [claimed] = await ormOf(tx)
    .insert(sandboxPackageDemo)
    .values({})
    .onConflictDoNothing()
    .returning({ id: sandboxPackageDemo.id });
  return claimed !== undefined;
}
