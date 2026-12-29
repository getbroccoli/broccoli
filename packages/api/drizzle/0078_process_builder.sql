ALTER TABLE "process_runs" DROP CONSTRAINT "process_runs_start_cause_known";--> statement-breakpoint
ALTER TABLE "process_runs" DROP CONSTRAINT "process_runs_trigger_event_follows_start_cause";--> statement-breakpoint
ALTER TABLE "process_run_step_progress" DROP CONSTRAINT "process_run_step_progress_columns_follow_status";--> statement-breakpoint
DROP INDEX "process_runs_one_in_progress_per_record";--> statement-breakpoint
ALTER TABLE "process_run_step_progress" ADD COLUMN "overdue_reminded_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "process_runs_one_in_progress_per_record" ON "process_runs" USING btree ("process_id","record_type","record_id") WHERE "process_runs"."status" = 'in_progress' and "process_runs"."start_cause" not in ('started_by_person', 'started_by_public_visitor', 'started_from_form');--> statement-breakpoint
ALTER TABLE "process_runs" ADD CONSTRAINT "process_runs_start_cause_known" CHECK ("process_runs"."start_cause" in ('started_on_record_date', 'started_by_admin', 'started_on_event', 'started_by_person', 'started_by_public_visitor', 'started_from_form'));--> statement-breakpoint
ALTER TABLE "process_runs" ADD CONSTRAINT "process_runs_trigger_event_follows_start_cause" CHECK (("process_runs"."start_cause" in ('started_on_event', 'started_from_form')) = ("process_runs"."trigger_event" is not null));--> statement-breakpoint
ALTER TABLE "process_run_step_progress" ADD CONSTRAINT "process_run_step_progress_columns_follow_status" CHECK (("process_run_step_progress"."status" in ('step_waiting_to_start', 'step_awaiting_task_completion')) = ("process_run_step_progress"."finished_at" is null)
        and ("process_run_step_progress"."status" not in ('step_waiting_to_start', 'step_not_reached') or "process_run_step_progress"."task_id" is null)
        and ("process_run_step_progress"."status" = 'step_skipped') = ("process_run_step_progress"."skip_reason" is not null)
        and ("process_run_step_progress"."skip_reason" is null or "process_run_step_progress"."skip_reason" in ('no_assignee_for_step', 'condition_not_met', 'approval_already_decided'))
        and ("process_run_step_progress"."result_code" is null or "process_run_step_progress"."status" = 'step_completed')
        and ("process_run_step_progress"."result_comment" is null or "process_run_step_progress"."result_code" is not null));