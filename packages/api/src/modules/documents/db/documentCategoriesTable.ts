import { sql } from "drizzle-orm";
import { boolean, check, integer, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";

import { DOCUMENT_VISIBILITIES } from "../domain";

/** Whether a category holds an employee's documents or the company's. */
export const DOCUMENT_CATEGORY_KINDS = ["EMPLOYEE_DOCUMENTS", "COMPANY_DOCUMENTS"] as const;

export type DocumentCategoryKind = (typeof DOCUMENT_CATEGORY_KINDS)[number];

/** The approvals a category may require before a document it holds counts as added. */
export const DOCUMENT_APPROVAL_PROCESS_KEYS = ["manager_approval", "owner_approval"] as const;

export type DocumentApprovalProcessKey = (typeof DOCUMENT_APPROVAL_PROCESS_KEYS)[number];

/** The unique index over category names, which "Payslips" and " payslips " share. */
export const DOCUMENT_CATEGORY_NAME_UNIQUE = "document_categories_name_unique";

/**
 * Where a document belongs. A suggested category keeps its key because built-in grants name it; one
 * of the company's own gets a `custom.` key.
 */
export const documentCategories = pgTable(
  "document_categories",
  {
    key: text("key").primaryKey(),
    name: text("name").notNull(),
    kind: text("kind", { enum: DOCUMENT_CATEGORY_KINDS }).notNull(),
    sensitive: boolean("sensitive").notNull().default(false),
    approvalProcessKey: text("approval_process_key", {
      enum: DOCUMENT_APPROVAL_PROCESS_KEYS,
    }),
    position: integer("position").notNull(),
    /**
     * Who sees its files: a new employee file starts with it, a company file always follows it.
     * Null leaves both to the permission profiles, as in workspaces older than this choice.
     */
    visibility: text("visibility", { enum: DOCUMENT_VISIBILITIES }),
  },
  (table) => [
    uniqueIndex(DOCUMENT_CATEGORY_NAME_UNIQUE).on(sql`lower(btrim(${table.name}))`),
    check(
      "document_categories_kind_known",
      sql`${table.kind} in ('EMPLOYEE_DOCUMENTS', 'COMPANY_DOCUMENTS')`,
    ),
    check(
      "document_categories_visibility_known",
      sql`${table.visibility} is null or ${table.visibility} = 'VISIBLE_TO_HR_ONLY' or (${table.kind} = 'COMPANY_DOCUMENTS' and ${table.visibility} = 'VISIBLE_TO_EVERYONE') or (${table.kind} = 'EMPLOYEE_DOCUMENTS' and ${table.visibility} in ('VISIBLE_TO_HR_AND_EMPLOYEE', 'VISIBLE_TO_HR_AND_MANAGER', 'VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER'))`,
    ),
    check(
      "document_categories_approval_known",
      sql`${table.approvalProcessKey} is null or ${table.approvalProcessKey} in ('manager_approval', 'owner_approval')`,
    ),
  ],
);
