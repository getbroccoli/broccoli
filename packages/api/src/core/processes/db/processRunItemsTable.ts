import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { processRuns } from "./processRunsTable";

/**
 * One record an approval request lists as an item, numbered from 1 in request order; results
 * outlive things, so the run's delete does not cascade here.
 */
export const processRunItems = pgTable(
  "process_run_items",
  {
    runId: uuid("run_id").notNull(),
    position: integer("position").notNull(),
    recordType: text("record_type").notNull(),
    recordId: text("record_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.runId, table.position] }),
    uniqueIndex("process_run_items_run_record_unique").on(
      table.runId,
      table.recordType,
      table.recordId,
    ),
    // One query gives an item's whole decision trail.
    index("process_run_items_record_idx").on(table.recordType, table.recordId),
    foreignKey({
      name: "process_run_items_run_fk",
      columns: [table.runId],
      foreignColumns: [processRuns.id],
    }),
    check("process_run_items_position_positive", sql`${table.position} >= 1`),
    check(
      "process_run_items_record_not_blank",
      sql`btrim(${table.recordType}) <> '' and btrim(${table.recordId}) <> ''`,
    ),
  ],
);

/** One item's answer in a run's outcome step; a result names an item of its run. */
export const processStepItemResults = pgTable(
  "process_step_item_results",
  {
    runId: uuid("run_id").notNull(),
    stepKey: text("step_key").notNull(),
    position: integer("position").notNull(),
    code: text("code").notNull(),
    comment: text("comment"),
    /** No foreign key, as the run keeps who decided after the person is erased. */
    byEmployeeId: uuid("by_employee_id").notNull(),
    onBehalfOfEmployeeId: uuid("on_behalf_of_employee_id"),
  },
  (table) => [
    primaryKey({ columns: [table.runId, table.stepKey, table.position] }),
    foreignKey({
      name: "process_step_item_results_item_fk",
      columns: [table.runId, table.position],
      foreignColumns: [processRunItems.runId, processRunItems.position],
    }),
    check("process_step_item_results_position_positive", sql`${table.position} >= 1`),
    check("process_step_item_results_step_key_not_blank", sql`btrim(${table.stepKey}) <> ''`),
    check("process_step_item_results_code_known", sql`${table.code} in ('approved', 'rejected')`),
    check(
      "process_step_item_results_comment_not_blank",
      sql`${table.comment} is null or btrim(${table.comment}) <> ''`,
    ),
  ],
);
