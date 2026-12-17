CREATE TABLE "process_run_items" (
	"run_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"record_type" text NOT NULL,
	"record_id" text NOT NULL,
	CONSTRAINT "process_run_items_run_id_position_pk" PRIMARY KEY("run_id","position"),
	CONSTRAINT "process_run_items_position_positive" CHECK ("process_run_items"."position" >= 1),
	CONSTRAINT "process_run_items_record_not_blank" CHECK (btrim("process_run_items"."record_type") <> '' and btrim("process_run_items"."record_id") <> '')
);
--> statement-breakpoint
CREATE TABLE "process_step_item_results" (
	"run_id" uuid NOT NULL,
	"step_key" text NOT NULL,
	"position" integer NOT NULL,
	"code" text NOT NULL,
	"comment" text,
	"by_employee_id" uuid NOT NULL,
	"on_behalf_of_employee_id" uuid,
	CONSTRAINT "process_step_item_results_run_id_step_key_position_pk" PRIMARY KEY("run_id","step_key","position"),
	CONSTRAINT "process_step_item_results_position_positive" CHECK ("process_step_item_results"."position" >= 1),
	CONSTRAINT "process_step_item_results_step_key_not_blank" CHECK (btrim("process_step_item_results"."step_key") <> ''),
	CONSTRAINT "process_step_item_results_code_known" CHECK ("process_step_item_results"."code" in ('approved', 'rejected')),
	CONSTRAINT "process_step_item_results_comment_not_blank" CHECK ("process_step_item_results"."comment" is null or btrim("process_step_item_results"."comment") <> '')
);
--> statement-breakpoint
ALTER TABLE "process_runs" DROP CONSTRAINT "process_runs_cancel_cause_known";--> statement-breakpoint
ALTER TABLE "process_run_step_progress" DROP CONSTRAINT "process_run_step_progress_assignee_note_known";--> statement-breakpoint
ALTER TABLE "process_run_items" ADD CONSTRAINT "process_run_items_run_fk" FOREIGN KEY ("run_id") REFERENCES "public"."process_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "process_step_item_results" ADD CONSTRAINT "process_step_item_results_item_fk" FOREIGN KEY ("run_id","position") REFERENCES "public"."process_run_items"("run_id","position") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "process_run_items_run_record_unique" ON "process_run_items" USING btree ("run_id","record_type","record_id");--> statement-breakpoint
CREATE INDEX "process_run_items_record_idx" ON "process_run_items" USING btree ("record_type","record_id");--> statement-breakpoint
ALTER TABLE "process_runs" ADD CONSTRAINT "process_runs_cancel_cause_known" CHECK ("process_runs"."cancel_cause" in ('cancelled_because_step_assignee_was_removed', 'cancelled_because_subject_was_removed', 'cancelled_because_record_was_withdrawn', 'cancelled_because_request_was_replaced', 'cancelled_because_person_left', 'cancelled_because_process_changed'));--> statement-breakpoint
ALTER TABLE "process_run_step_progress" ADD CONSTRAINT "process_run_step_progress_assignee_note_known" CHECK ("process_run_step_progress"."assignee_note" in ('assignee_is_owner_because_subject_has_no_manager', 'assignee_is_owner_because_requester_cannot_decide', 'assignee_is_admin_because_requester_cannot_decide', 'assignee_is_requester_because_no_other_approver'));