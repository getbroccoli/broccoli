import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { employees } from "../../employees/db";
import { documentCategories } from "./documentCategoriesTable";

/** The index that keeps two sibling folders from sharing a name, ignoring case and outer spaces. */
export const DOCUMENT_FOLDER_NAME_UNIQUE = "document_folders_sibling_name_unique";

/** The foreign keys a folder written into a category or for an employee deleted meanwhile breaks. */
export const DOCUMENT_FOLDERS_CATEGORY_FOREIGN_KEY =
  "document_folders_category_document_categories_key_fk";
export const DOCUMENT_FOLDERS_EMPLOYEE_FOREIGN_KEY = "document_folders_employee_id_employees_id_fk";

/** The foreign key that keeps a folder holding folders from being deleted. */
export const DOCUMENT_FOLDERS_PARENT_FOREIGN_KEY =
  "document_folders_parent_id_document_folders_id_fk";

/**
 * A folder inside a category, for one employee's documents or the company's, nested through its
 * parent. Its category and employee are its documents' and its subfolders'; it goes with either.
 */
export const documentFolders = pgTable(
  "document_folders",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    category: text("category")
      .notNull()
      .references(() => documentCategories.key, { onDelete: "cascade" }),
    employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => documentFolders.id),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    // A missing employee or parent counts as one value, so company and top-level siblings clash too.
    uniqueIndex(DOCUMENT_FOLDER_NAME_UNIQUE).on(
      table.category,
      sql`coalesce(${table.employeeId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      sql`coalesce(${table.parentId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      sql`lower(btrim(${table.name}))`,
    ),
    index("document_folders_parent_idx").on(table.parentId),
  ],
);
