import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { files } from "../../../core/files";
import { employees } from "../../employees/db";
import { EMPLOYEE_DOCUMENT_VISIBILITIES } from "../domain";
import { documentCategories } from "./documentCategoriesTable";
import { documentFolders } from "./documentFoldersTable";

/** The states a document may wait in once a category requires approval; null once it counts. */
export const DOCUMENT_STATUSES = ["PENDING_APPROVAL", "APPROVED", "REJECTED"] as const;

/** The foreign key that keeps an employee with documents from being deleted. */
export const DOCUMENTS_EMPLOYEE_FOREIGN_KEY = "documents_employee_id_employees_id_fk";

/** The foreign key that keeps a category holding documents from being deleted. */
export const DOCUMENTS_CATEGORY_FOREIGN_KEY = "documents_category_document_categories_key_fk";

/** The foreign key that keeps a folder holding documents from being deleted. */
export const DOCUMENTS_FOLDER_FOREIGN_KEY = "documents_folder_id_document_folders_id_fk";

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
    /** Null at the category's top level; a folder holding documents cannot be deleted. */
    folderId: uuid("folder_id").references(() => documentFolders.id),
    name: text("name").notNull(),
    fileId: uuid("file_id")
      .notNull()
      .unique()
      .references(() => files.id),
    sizeBytes: integer("size_bytes").notNull(),
    mimeType: text("mime_type").notNull(),
    status: text("status", { enum: DOCUMENT_STATUSES }),
    /** Who sees this employee file; null leaves it to the permission profiles. */
    visibility: text("visibility", { enum: EMPLOYEE_DOCUMENT_VISIBILITIES }),
    addedByEmployeeId: uuid("added_by_employee_id").references(() => employees.id, {
      onDelete: "set null",
    }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("documents_employee_category_idx").on(table.employeeId, table.category),
    index("documents_folder_idx").on(table.folderId),
    check(
      "documents_visibility_known",
      sql`${table.visibility} is null or (${table.employeeId} is not null and ${table.visibility} in ('VISIBLE_TO_HR_ONLY', 'VISIBLE_TO_HR_AND_EMPLOYEE', 'VISIBLE_TO_HR_AND_MANAGER', 'VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER'))`,
    ),
    check(
      "documents_status_known",
      sql`${table.status} is null or ${table.status} in ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')`,
    ),
  ],
);
