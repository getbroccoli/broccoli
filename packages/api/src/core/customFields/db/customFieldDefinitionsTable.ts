import { pgTable, text } from "drizzle-orm/pg-core";
import type { CustomFieldDefinition } from "@getbroccoli/sdk/customFields";
import { jsonb } from "@getbroccoli/sdk/db";

/** The custom field definitions the instance last loaded, which later starts may only change without losing data. */
export const customFieldDefinitions = pgTable("custom_field_definitions", {
  fieldId: text("field_id").primaryKey(),
  moduleId: text("module_id").notNull(),
  /** The record type it is on, such as `employee`. */
  recordType: text("record_type").notNull(),
  definition: jsonb("definition").$type<CustomFieldDefinition>().notNull(),
});
