ALTER TABLE "process_runs" DROP CONSTRAINT "process_runs_cancel_cause_known";--> statement-breakpoint
ALTER TABLE "process_versions" ADD COLUMN "value_bindings" jsonb;--> statement-breakpoint
ALTER TABLE "process_runs" ADD COLUMN "subject_is_starter" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Runs a person opened without a record kept the person who started it as their subject.
UPDATE "process_runs" SET "subject_is_starter" = true
WHERE "start_cause" = 'started_by_person'
  AND (("record_type" = 'employee' AND "record_id" = "started_by_employee_id"::text)
    OR ("record_type" = 'user' AND "record_id" = "started_by_user_id"));--> statement-breakpoint
ALTER TABLE "process_run_visits" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "process_run_visits" ADD CONSTRAINT "process_run_visits_task_id_unique" UNIQUE("task_id");--> statement-breakpoint
ALTER TABLE "process_runs" ADD CONSTRAINT "process_runs_cancel_cause_known" CHECK ("process_runs"."cancel_cause" in ('cancelled_because_step_assignee_was_removed', 'cancelled_because_subject_was_removed', 'cancelled_because_record_was_withdrawn', 'cancelled_because_person_left', 'cancelled_because_process_changed'));