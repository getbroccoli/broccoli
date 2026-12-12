import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { LabelColour } from "@getbroccoli/sdk/records";

import { user } from "../../auth";

export const LABEL_NAME_UNIQUE = "labels_name_unique";

export const labels = pgTable(
  "labels",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    name: text("name").notNull(),
    colour: text("colour").$type<LabelColour>().notNull(),
    description: text("description"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    uniqueIndex(LABEL_NAME_UNIQUE).on(sql`lower(${table.name})`),
    check("labels_name_length", sql`char_length(${table.name}) between 1 and 50`),
    check("labels_description_length", sql`char_length(${table.description}) <= 300`),
  ],
);

export const recordLabels = pgTable(
  "record_labels",
  {
    recordType: text("record_type").notNull(),
    recordId: text("record_id").notNull(),
    labelId: uuid("label_id")
      .notNull()
      .references(() => labels.id),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.recordType, table.recordId, table.labelId] }),
    index("record_labels_label_type_idx").on(table.labelId, table.recordType),
  ],
);
