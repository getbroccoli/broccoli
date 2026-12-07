import { sql } from "drizzle-orm";
import { boolean, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { Operation } from "@broccoli/sdk/security";
import { jsonb } from "@broccoli/sdk/db";

import type { StoredGrant } from "../domain";

/**
 * A workspace's changes to permission profiles: a custom profile's labels and grants, and the
 * changes later issues store for built-in ones. A missing built-in row means its code definition.
 */
export const permissionProfiles = pgTable(
  "permission_profiles",
  {
    /** A custom profile's `custom.<id>`, or a built-in profile's key; never changes. */
    key: text("key").primaryKey(),
    builtIn: boolean("built_in").notNull(),
    active: boolean("active").notNull().default(true),
    label: text("label").notNull(),
    /** Null for built-in profiles, which take code's description. */
    description: text("description"),
    added: jsonb("added").$type<StoredGrant[]>().notNull().default([]),
    removed: jsonb("removed").$type<string[]>().notNull().default([]),
    operationsAdded: jsonb("operations_added").$type<Operation[]>().notNull().default([]),
    operationsRemoved: jsonb("operations_removed").$type<Operation[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // "HR" and "hr" are one profile label, also when two people take it at the same moment.
  (table) => [uniqueIndex(PERMISSION_PROFILE_LABEL_UNIQUE).on(sql`lower(${table.label})`)],
);

export const PERMISSION_PROFILE_LABEL_UNIQUE = "permission_profiles_label_unique";
