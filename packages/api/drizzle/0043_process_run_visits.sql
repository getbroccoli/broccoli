CREATE TABLE "process_run_visits" (
	"run_id" uuid NOT NULL,
	"visit" integer NOT NULL,
	"step_key" text NOT NULL,
	"result" text,
	"values" jsonb NOT NULL,
	"visited_at" timestamp with time zone NOT NULL,
	CONSTRAINT "process_run_visits_run_id_visit_pk" PRIMARY KEY("run_id","visit"),
	CONSTRAINT "process_run_visits_visit_positive" CHECK ("process_run_visits"."visit" > 0)
);
--> statement-breakpoint
ALTER TABLE "process_runs" DROP CONSTRAINT "process_runs_start_cause_known";--> statement-breakpoint
ALTER TABLE "process_runs" DROP CONSTRAINT "process_runs_cancel_cause_known";--> statement-breakpoint
DROP INDEX "process_runs_one_in_progress_per_record";--> statement-breakpoint
ALTER TABLE "process_runs" ADD COLUMN "started_by_user_id" text;--> statement-breakpoint
ALTER TABLE "process_run_visits" ADD CONSTRAINT "process_run_visits_run_fk" FOREIGN KEY ("run_id") REFERENCES "public"."process_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "process_runs_one_in_progress_per_record" ON "process_runs" USING btree ("process_id","record_type","record_id") WHERE "process_runs"."status" = 'in_progress' and "process_runs"."start_cause" <> 'started_by_person';--> statement-breakpoint
ALTER TABLE "process_runs" ADD CONSTRAINT "process_runs_started_by_user_follows_start_cause" CHECK (("process_runs"."start_cause" = 'started_by_person') = ("process_runs"."started_by_user_id" is not null));--> statement-breakpoint
ALTER TABLE "process_runs" ADD CONSTRAINT "process_runs_start_cause_known" CHECK ("process_runs"."start_cause" in ('started_on_record_date', 'started_by_admin', 'started_on_event', 'started_by_person'));--> statement-breakpoint
ALTER TABLE "process_runs" ADD CONSTRAINT "process_runs_cancel_cause_known" CHECK ("process_runs"."cancel_cause" in ('cancelled_because_step_assignee_was_removed', 'cancelled_because_subject_was_removed', 'cancelled_because_record_was_withdrawn', 'cancelled_because_person_left'));