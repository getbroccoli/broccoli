import { getTableColumns, sql } from "drizzle-orm";
import { boolean, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { CustomFieldValues } from "@broccoli/sdk/customFields";
import { jsonb } from "@broccoli/sdk/db";

import { user } from "../../../core/auth";
import { files } from "../../../core/files";
import { departments } from "./departmentsTable";
import { locations } from "./locationsTable";

export const employees = pgTable(
  "employees",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email").notNull().unique("employees_email_unique"),
    jobTitle: text("job_title"),
    /** Where they work now; a location someone is in cannot be deleted. */
    locationId: uuid("location_id").references(() => locations.id),
    /** The department they are in now; a department someone is in cannot be deleted. */
    departmentId: uuid("department_id").references(() => departments.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** The employee owns this file and deletes it with the employee. */
    avatarFileId: uuid("avatar_file_id").references(() => files.id),
    /** Part of the sample company, which tells whether the instance holds demo data. */
    isDemo: boolean("is_demo").notNull().default(false),
    /** The user who signs in as this employee, or null. */
    userId: text("user_id")
      .unique("employees_user_id_unique")
      .references(() => user.id, { onDelete: "set null" }),
    /** Custom field values by field id, as core's custom fields check them. */
    fields: jsonb("fields").$type<CustomFieldValues>().notNull().default({}),
  },
  (table) => [
    // Serves the list order, which is also the keyset of its cursor.
    index("employees_name_order_idx").on(
      sql`lower(${table.firstName})`,
      sql`lower(${table.lastName})`,
      table.id,
    ),
  ],
);

const allColumns = getTableColumns(employees);

/**
 * The columns employee reads select: every one but the custom field values, which only custom
 * fields read, and the department, which only department counts read.
 */
export const EMPLOYEE_COLUMNS = Object.fromEntries(
  Object.entries(allColumns).filter(([name]) => name !== "fields" && name !== "departmentId"),
) as Omit<typeof allColumns, "fields" | "departmentId">;
