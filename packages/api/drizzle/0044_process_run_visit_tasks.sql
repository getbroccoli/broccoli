ALTER TABLE "process_runs" ADD COLUMN "subject_is_starter" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "process_run_visits" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "process_run_visits" ADD CONSTRAINT "process_run_visits_task_id_unique" UNIQUE("task_id");