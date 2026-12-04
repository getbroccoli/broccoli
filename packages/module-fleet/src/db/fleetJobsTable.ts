import { check, date, index, pgTable, sql, text, uuid } from "@broccoli/sdk/db";

import { fleetTrucks } from "./fleetTrucksTable";

/** The statuses a job moves through, as the record port's choice options name them. */
export const JOB_STATUSES = ["planned", "driving", "done"] as const;

/**
 * A job a driver drives on one day; its subject is its driver, so a job without one is about
 * nobody. The migration adds the foreign keys to employees, which another module owns.
 */
export const fleetJobs = pgTable(
  "fleet_jobs",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    reference: text("reference").notNull(),
    truckId: uuid("truck_id").references(() => fleetTrucks.id, { onDelete: "set null" }),
    driverId: uuid("driver_id"),
    dispatcherId: uuid("dispatcher_id"),
    // Null until the job is planned for a day; such a job starts no date process.
    date: date("date"),
    status: text("status", { enum: JOB_STATUSES }).notNull(),
  },
  (table) => [
    // The port's default order, title then id, pages through this index.
    index("fleet_jobs_reference_idx").on(table.reference, table.id),
    index("fleet_jobs_driver_idx").on(table.driverId),
    index("fleet_jobs_dispatcher_idx").on(table.dispatcherId),
    index("fleet_jobs_date_idx").on(table.date),
    // Removing a truck clears its jobs' truck through this index.
    index("fleet_jobs_truck_idx").on(table.truckId),
    check(
      "fleet_jobs_status_check",
      sql`${table.status} in (${sql.raw(JOB_STATUSES.map((status) => `'${status}'`).join(", "))})`,
    ),
  ],
);
