import { inArray, type SQL, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { jsonb } from "@getbroccoli/sdk/db";

import {
  ASSIGNEE_NOTES,
  CANCEL_CAUSES,
  MANUAL_START_CAUSES,
  RUN_STATUSES,
  SKIP_REASONS,
  START_CAUSES,
  type RunStep,
  STEP_STATUSES,
  type TriggerEvent,
} from "../domain";
import { processes, processVersions } from "./processesTable";

/**
 * One run of a process version for one record. The migration adds the foreign keys to employees,
 * which another module owns: a removed person leaves the run, without them.
 */
export const processRuns = pgTable(
  "process_runs",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    processId: uuid("process_id").notNull(),
    processVersionId: uuid("process_version_id").notNull(),
    recordType: text("record_type").notNull(),
    recordId: text("record_id").notNull(),
    /** No foreign key: a run must still see that its subject was removed. */
    subjectEmployeeId: uuid("subject_employee_id"),
    /** A manual run opened without a record, kept about the person who started it. */
    subjectIsStarter: boolean("subject_is_starter").notNull().default(false),
    startCause: text("start_cause", { enum: START_CAUSES }).notNull(),
    startedByEmployeeId: uuid("started_by_employee_id"),
    /** No foreign key, as for the subject: a manual run keeps who started it. */
    startedByUserId: text("started_by_user_id"),
    /** The visitor who started a run at a public link: a hash of their token, never the token. */
    startedByPublicVisitorId: text("started_by_public_visitor_id"),
    triggerDate: date("trigger_date", { mode: "string" }).$type<CalendarDate>(),
    startKey: text("start_key"),
    triggerEvent: jsonb("trigger_event").$type<TriggerEvent>(),
    startDay: date("start_day", { mode: "string" }).$type<CalendarDate>().notNull(),
    status: text("status", { enum: RUN_STATUSES }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledByEmployeeId: uuid("cancelled_by_employee_id"),
    cancelCause: text("cancel_cause", { enum: CANCEL_CAUSES }),
    cancelReason: text("cancel_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "process_runs_process_fk",
      columns: [table.processId],
      foreignColumns: [processes.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "process_runs_version_fk",
      columns: [table.processId, table.processVersionId],
      foreignColumns: [processVersions.processId, processVersions.id],
    }),
    uniqueIndex("process_runs_start_key_unique")
      .on(table.processId, table.startKey)
      .where(sql`${table.startKey} is not null`),
    // A person may run a manual process on one record, or send a form, several times at once.
    uniqueIndex(RUN_IN_PROGRESS_PER_RECORD)
      .on(table.processId, table.recordType, table.recordId)
      .where(
        sql`${table.status} = 'in_progress' and ${table.startCause} not in ('started_by_person', 'started_by_public_visitor', 'started_from_form')`,
      ),
    index("process_runs_process_status_idx").on(table.processId, table.status),
    // Whether a record ever had a run of the process, which the daily job asks for each due record.
    index("process_runs_record_idx").on(table.processId, table.recordType, table.recordId),
    index("process_runs_subject_idx").on(table.subjectEmployeeId),
    check(
      "process_runs_status_known",
      sql`${table.status} in ('in_progress', 'finished', 'cancelled')`,
    ),
    check(
      "process_runs_start_cause_known",
      sql`${table.startCause} in ('started_on_record_date', 'started_by_admin', 'started_on_event', 'started_by_person', 'started_by_public_visitor', 'started_from_form')`,
    ),
    ...starterChecks(table),
    check(
      "process_runs_cancel_cause_known",
      sql`${table.cancelCause} in ('cancelled_because_step_assignee_was_removed', 'cancelled_because_subject_was_removed', 'cancelled_because_record_was_withdrawn', 'cancelled_because_request_was_replaced', 'cancelled_because_person_left', 'cancelled_because_process_changed')`,
    ),
    check(
      "process_runs_columns_follow_status",
      sql`(${table.status} = 'finished') = (${table.finishedAt} is not null)
        and (${table.status} = 'cancelled') = (${table.cancelledAt} is not null)
        and (${table.cancelledAt} is null) = (${table.cancelCause} is null)
        and (${table.cancelledAt} is null) = (${table.cancelReason} is null)
        and (${table.cancelReason} is null or btrim(${table.cancelReason}) <> '')`,
    ),
  ],
);

/** Who started a run follows how it started: a person's user, a public visitor, or an event. */
function starterChecks(
  table: Record<
    "startCause" | "startedByUserId" | "startedByPublicVisitorId" | "triggerEvent",
    AnyPgColumn
  >,
) {
  return [
    check(
      "process_runs_started_by_user_follows_start_cause",
      sql`(${table.startCause} = 'started_by_person') = (${table.startedByUserId} is not null)`,
    ),
    check(
      "process_runs_started_by_public_visitor_follows_start_cause",
      sql`(${table.startCause} = 'started_by_public_visitor') = (${table.startedByPublicVisitorId} is not null)`,
    ),
    check(
      "process_runs_trigger_event_follows_start_cause",
      sql`(${table.startCause} in ('started_on_event', 'started_from_form')) = (${table.triggerEvent} is not null)`,
    ),
  ];
}

/** The index that keeps one run of a process in progress per record. */
export const RUN_IN_PROGRESS_PER_RECORD = "process_runs_one_in_progress_per_record";

/**
 * A run's progress on each step of its version's definition, by `step_key`; created with the run,
 * a step that waits for others without a task until it starts.
 */
export const runStepProgress = pgTable(
  "process_run_step_progress",
  {
    runId: uuid("run_id").notNull(),
    stepKey: text("step_key").notNull(),
    status: text("status", { enum: STEP_STATUSES }).notNull(),
    /** The migration adds its foreign key to tasks: a removed assignee's task goes, the step stays. */
    taskId: uuid("task_id").unique(),
    assigneeNote: text("assignee_note", { enum: ASSIGNEE_NOTES }),
    skipReason: text("skip_reason", { enum: SKIP_REASONS }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** The task's result, kept here as removing the assignee takes the task. */
    resultCode: text("result_code"),
    resultComment: text("result_comment"),
    /** When its assignee was reminded that the task is overdue; once per start of the step. */
    overdueRemindedAt: timestamp("overdue_reminded_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.runId, table.stepKey] }),
    foreignKey({
      name: "process_run_step_progress_run_fk",
      columns: [table.runId],
      foreignColumns: [processRuns.id],
    }).onDelete("cascade"),
    check("process_run_step_progress_key_not_blank", sql`btrim(${table.stepKey}) <> ''`),
    check(
      "process_run_step_progress_status_known",
      sql`${table.status} in ('step_waiting_to_start', 'step_awaiting_task_completion', 'step_completed', 'step_skipped', 'step_not_reached', 'step_cancelled')`,
    ),
    check(
      "process_run_step_progress_assignee_note_known",
      sql`${table.assigneeNote} in ('assignee_is_owner_because_subject_has_no_manager', 'assignee_is_owner_because_requester_cannot_decide', 'assignee_is_admin_because_requester_cannot_decide', 'assignee_is_requester_because_no_other_approver')`,
    ),
    check(
      "process_run_step_progress_columns_follow_status",
      sql`(${table.status} in ('step_waiting_to_start', 'step_awaiting_task_completion')) = (${table.finishedAt} is null)
        and (${table.status} not in ('step_waiting_to_start', 'step_not_reached') or ${table.taskId} is null)
        and (${table.status} = 'step_skipped') = (${table.skipReason} is not null)
        and (${table.skipReason} is null or ${table.skipReason} in ('no_assignee_for_step', 'condition_not_met', 'approval_already_decided'))
        and (${table.resultCode} is null or ${table.status} = 'step_completed')
        and (${table.resultComment} is null or ${table.resultCode} is not null)`,
    ),
  ],
);

/**
 * One visit of a module process's run to a step, in order from 1: a page step's result and values,
 * none while open; an action step's `recordId` when its action created a record. The run and visit
 * number keep a result or action from being stored twice. A run keeps its steps here, never in
 * step progress.
 */
export const runVisits = pgTable(
  "process_run_visits",
  {
    runId: uuid("run_id").notNull(),
    visit: integer("visit").notNull(),
    stepKey: text("step_key").notNull(),
    result: text("result"),
    values: jsonb("values").$type<Record<string, string | null>>().notNull(),
    visitedAt: timestamp("visited_at", { withTimezone: true }).notNull(),
    /** The task giving a page visit to its assignee; none for a page the person running the run sees at once. */
    taskId: uuid("task_id").unique(),
  },
  (table) => [
    primaryKey({ columns: [table.runId, table.visit] }),
    foreignKey({
      name: "process_run_visits_run_fk",
      columns: [table.runId],
      foreignColumns: [processRuns.id],
    }).onDelete("cascade"),
    check("process_run_visits_visit_positive", sql`${table.visit} > 0`),
  ],
);

/** A stored step row as the run sees it, its result columns as one result. */
export function toRunStep({
  resultCode,
  resultComment,
  ...row
}: Omit<typeof runStepProgress.$inferSelect, "overdueRemindedAt">): RunStep {
  return {
    ...row,
    result: resultCode === null ? null : { code: resultCode, comment: resultComment },
  };
}

/** A step's result as its columns. */
export function resultColumnsOf({ result }: Pick<RunStep, "result">) {
  return { resultCode: result?.code ?? null, resultComment: result?.comment ?? null };
}

/** Whether a run was started on a screen, by a signed-in person or a public visitor. */
export function startedOnScreen(startCause: AnyPgColumn): SQL {
  return inArray(startCause, [...MANUAL_START_CAUSES]);
}

/** Whether the run keeps its steps as visits, as a module process's run does from its first store; other runs keep step progress. */
export function keepsVisits(runId: AnyPgColumn): SQL {
  return sql`exists (select 1 from ${runVisits} where ${runVisits.runId} = ${runId})`;
}
