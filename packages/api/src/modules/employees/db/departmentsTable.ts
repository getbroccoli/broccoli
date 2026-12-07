import { sql } from "drizzle-orm";
import { check, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** A named part of the company each person may belong to, one at a time. */
export const departments = pgTable(
  "departments",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Trimmed, in the case it was given. */
    name: text("name").notNull(),
  },
  (table) => [
    // "Engineering" and " engineering" are one department.
    uniqueIndex(DEPARTMENT_NAME_UNIQUE).on(sql`lower(btrim(${table.name}))`),
    check("departments_name_not_blank", sql`btrim(${table.name}) <> ''`),
  ],
);

export const DEPARTMENT_NAME_UNIQUE = "departments_name_unique";
