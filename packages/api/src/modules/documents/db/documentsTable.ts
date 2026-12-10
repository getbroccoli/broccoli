import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { files } from "../../../core/files";
import { employees } from "../../employees/db";
import { documentCategories } from "./documentCategoriesTable";

/** The states a document may wait in once a category requires approval; null once it counts. */
export const DOCUMENT_STATUSES = ["PENDING_APPROVAL", "APPROVED", "REJECTED"] as const;

/** The foreign key that keeps an employee with documents from being deleted. */
export const DOCUMENTS_EMPLOYEE_FOREIGN_KEY = "documents_employee_id_employees_id_fk";

/** The foreign key that keeps a category holding documents from being deleted. */
export const DOCUMENTS_CATEGORY_FOREIGN_KEY = "documents_category_document_categories_key_fk";

export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/**
 * One document kept about an employee: its name and MIME type stay on the row so lists never read
 * its bytes. The employee it is about cannot be deleted while it stays.
 */
export const documents = pgTable(
  "documents",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "restrict" }),
    category: text("category")
      .notNull()
      .references(() => documentCategories.key),
    name: text("name").notNull(),
    fileId: uuid("file_id")
      .notNull()
      .unique()
      .references(() => files.id),
    sizeBytes: integer("size_bytes").notNull(),
    mimeType: text("mime_type").notNull(),
    status: text("status", { enum: DOCUMENT_STATUSES }),
    addedByEmployeeId: uuid("added_by_employee_id").references(() => employees.id, {
      onDelete: "set null",
    }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("documents_employee_category_idx").on(table.employeeId, table.category),
    check(
      "documents_status_known",
      sql`${table.status} is null or ${table.status} in ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')`,
    ),
  ],
);
