CREATE TABLE "fleet_jobs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"reference" text NOT NULL,
	"truck_id" uuid,
	"driver_id" uuid,
	"dispatcher_id" uuid,
	"date" date NOT NULL,
	"status" text NOT NULL,
	CONSTRAINT "fleet_jobs_status_check" CHECK ("fleet_jobs"."status" in ('planned', 'driving', 'done'))
);
--> statement-breakpoint
CREATE TABLE "fleet_trucks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"plate" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fleet_jobs" ADD CONSTRAINT "fleet_jobs_truck_id_fleet_trucks_id_fk" FOREIGN KEY ("truck_id") REFERENCES "public"."fleet_trucks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fleet_jobs_reference_idx" ON "fleet_jobs" USING btree ("reference","id");--> statement-breakpoint
CREATE INDEX "fleet_jobs_driver_idx" ON "fleet_jobs" USING btree ("driver_id");--> statement-breakpoint
CREATE INDEX "fleet_jobs_dispatcher_idx" ON "fleet_jobs" USING btree ("dispatcher_id");--> statement-breakpoint
CREATE INDEX "fleet_jobs_date_idx" ON "fleet_jobs" USING btree ("date");--> statement-breakpoint
CREATE INDEX "fleet_jobs_truck_idx" ON "fleet_jobs" USING btree ("truck_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fleet_trucks_plate_idx" ON "fleet_trucks" USING btree ("plate");--> statement-breakpoint
ALTER TABLE "fleet_jobs" ADD CONSTRAINT "fleet_jobs_driver_id_employees_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fleet_jobs" ADD CONSTRAINT "fleet_jobs_dispatcher_id_employees_id_fk" FOREIGN KEY ("dispatcher_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;
