import { z } from "zod";
import { ApplicationError, parseUuid } from "@broccoli/sdk";
import type { Tx } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";
import type { ProcessActionRegistrations } from "@broccoli/sdk/processes";
import type { FieldChange, Records } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import { jobRepository } from "../db";

/** Jobs' permission object and record type. */
const JOB = "acme.fleet.job";
const JOB_RECORD = "acme.fleet.Job";

/**
 * The actions a process's action steps run on jobs: reassign a job's driver and add a planned job.
 * Each runs as Broccoli but writes only as an author who may write every job, as each of the
 * fleet's write grants does, checked first, before any read or lock; it names the author in the
 * job's history and publishes its event once the change commits.
 */
export function jobActions(employees: Employees, records: Records): ProcessActionRegistrations {
  const mayUpdate = (author: SecurityContext) => author.requireEveryRecord(JOB, "update");
  const mayCreate = (author: SecurityContext) => author.requireEveryRecord(JOB, "create");
  return {
    "acme.fleet.reassignJob": {
      params: z.object({ jobId: z.string(), driverId: z.string().nullable() }),
      authorize: mayUpdate,
      run: async (_, tx, { params, author, cause }) => {
        // First, so a person who may not write learns nothing of the job or driver.
        mayUpdate(author);
        // Before the job, as deleting an employee takes employee writes before it clears their jobs' driver.
        await employees.trusted(tx).holdWrites();
        const jobId = parseUuid(params.jobId);
        const [job] = jobId ? await jobRepository(tx).lockByIds([jobId]) : [];
        if (!job) throw new ApplicationError("NOT_FOUND", "There is no such job.");
        const { driverId, change } = await driverChange(
          employees,
          tx,
          job.driverId,
          params.driverId,
        );
        if (job.driverId === driverId) return;
        await jobRepository(tx).setDriver(job.id, driverId);
        await records.trusted(tx).appendHistory(author, {
          recordType: JOB_RECORD,
          operation: "UPDATED",
          cause,
          records: [{ recordId: job.id, changes: [change] }],
        });
        tx.publish("acme.fleet.job_updated", { jobId: job.id, fields: ["driver"] });
      },
    },
    "acme.fleet.createJob": {
      params: z.object({
        reference: z.string().trim().min(1),
        date: z.iso.date().optional(),
        driverId: z.string().nullish(),
      }),
      creates: JOB_RECORD,
      authorize: mayCreate,
      run: async (_, tx, { params, author, cause }) => {
        mayCreate(author);
        await employees.trusted(tx).holdWrites();
        const { driverId, change } = await driverChange(employees, tx, null, params.driverId);
        const job = await jobRepository(tx).insertJob({
          reference: params.reference,
          date: params.date ?? null,
          driverId,
          status: "planned",
        });
        await records.trusted(tx).appendHistory(author, {
          recordType: JOB_RECORD,
          operation: "CREATED",
          cause,
          records: [
            {
              recordId: job.id,
              changes: [
                { field: "reference", oldValue: null, newValue: job.reference },
                change,
                { field: "date", oldValue: null, newValue: job.date },
                { field: "status", oldValue: null, newValue: job.status },
              ],
            },
          ],
        });
        tx.publish("acme.fleet.job_created", { jobId: job.id });
        return { createdRecord: { recordType: JOB_RECORD, recordId: job.id } };
      },
    },
  };
}

/**
 * The driver given, an employee's id or none, and its change from the old driver, with each side's
 * name as it shows now; INVALID_INPUT for an id that names no employee.
 */
async function driverChange(
  employees: Employees,
  tx: Tx,
  oldValue: string | null,
  given: string | null | undefined,
): Promise<{ driverId: string | null; change: FieldChange }> {
  const newValue = given == null ? null : parseUuid(given);
  const found = await employees.trusted(tx).read([oldValue, newValue].filter((id) => id !== null));
  if (given != null && !(newValue && found.has(newValue))) {
    throw new ApplicationError("INVALID_INPUT", "The driver is not a person in Broccoli.", [
      { field: "driverId", code: "not_found" },
    ]);
  }
  const label = (id: string | null) => {
    const employee = id && found.get(id);
    return employee ? `${employee.firstName} ${employee.lastName}` : null;
  };
  return {
    driverId: newValue,
    change: {
      field: "driver",
      oldValue,
      oldLabel: label(oldValue),
      newValue,
      newLabel: label(newValue),
    },
  };
}
