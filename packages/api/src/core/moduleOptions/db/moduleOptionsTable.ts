import { sql } from "drizzle-orm";
import { pgTable, text } from "drizzle-orm/pg-core";
import { jsonb } from "@getbroccoli/sdk/db";

/**
 * One row per module that declares options, holding the values people changed by option key; an
 * option missing from `values` reads its default. Changes and module writes lock the row.
 */
export const moduleOptions = pgTable("module_options", {
  moduleId: text("module_id").primaryKey(),
  values: jsonb("values")
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
});
