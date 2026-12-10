import { sql } from "drizzle-orm";
import { boolean, check, integer, pgTable, text } from "drizzle-orm/pg-core";

/** Whether a category holds an employee's documents or the company's. */
export const DOCUMENT_CATEGORY_KINDS = ["EMPLOYEE_DOCUMENTS", "COMPANY_DOCUMENTS"] as const;

export type DocumentCategoryKind = (typeof DOCUMENT_CATEGORY_KINDS)[number];

/** The approvals a category may require before a document it holds counts as added. */
export const DOCUMENT_APPROVAL_PROCESS_KEYS = ["manager_approval", "owner_approval"] as const;

export type DocumentApprovalProcessKey = (typeof DOCUMENT_APPROVAL_PROCESS_KEYS)[number];

/**
 * Where a document belongs. Seeded keys stay stable because built-in grants name them; one of the
 * company's own gets a `custom.` key. Nothing reads `sensitive` or `approvalProcessKey` yet.
 */
export const documentCategories = pgTable(
  "document_categories",
  {
    key: text("key").primaryKey(),
    name: text("name").notNull().unique(),
    kind: text("kind", { enum: DOCUMENT_CATEGORY_KINDS }).notNull(),
    sensitive: boolean("sensitive").notNull().default(false),
    approvalProcessKey: text("approval_process_key", {
      enum: DOCUMENT_APPROVAL_PROCESS_KEYS,
    }),
    position: integer("position").notNull(),
  },
  (table) => [
    check(
      "document_categories_kind_known",
      sql`${table.kind} in ('EMPLOYEE_DOCUMENTS', 'COMPANY_DOCUMENTS')`,
    ),
    check(
      "document_categories_approval_known",
      sql`${table.approvalProcessKey} is null or ${table.approvalProcessKey} in ('manager_approval', 'owner_approval')`,
    ),
  ],
);
