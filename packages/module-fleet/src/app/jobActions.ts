import { z } from "zod";
import { ApplicationError, parseUuid } from "@broccoli/sdk";
import type { Tx } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";
import type { ProcessActionRegistrations } from "@broccoli/sdk/processes";
import type { FieldChange, Records } from "@broccoli/sdk/records";
import type { RecordAction, SecurityContext, Subject } from "@broccoli/sdk/security";

import { jobRepository } from "../db";

/** Jobs' permission object and record type. */
const JOB = "acme.fleet.job";
const JOB_RECORD = "acme.fleet.Job";

/**
 * The actions a process's action steps run on jobs: reassign a job's driver and add a planned job.
 * Each runs as Broccoli but writes only what its author may write directly, the author named in
 * the job's history, and publishes its event once the change commits.
 */
export function jobActions(employees: Employees, records: Records): ProcessActionRegistrations {
  return {
    "acme.fleet.reassignJob": {
      params: z.object({ jobId: z.string(), driverId: z.string().nullable() }),
      run: async (_, tx, { params, author, cause }) => {
        // Before the job, as deleting an employee takes employee writes before it clears their jobs' driver.
        await employees.trusted(tx).holdWrites();
        const jobId = parseUuid(params.jobId);
        const [job] = jobId ? await jobRepository(tx).lockByIds([jobId]) : [];
        if (!job) throw new ApplicationError("NOT_FOUND", "There is no such job.");
        // The write first, so a person who may not make it learns nothing of the driver.
        await requireDirect(records, author, "update", [job.driverId, params.driverId], {
          message: "You may not change this job.",
        });
        const driverId = params.driverId
          ? await existingDriver(employees, tx, params.driverId)
          : null;
        if (job.driverId === driverId) return;
        await jobRepository(tx).setDriver(job.id, driverId);
        await records.trusted(tx).appendHistory(author, {
          recordType: JOB_RECORD,
          operation: "UPDATED",
          cause,
          records: [
            {
              recordId: job.id,
              changes: [await driverChange(employees, tx, job.driverId, driverId)],
            },
          ],
        });
        tx.publish("acme.fleet.job_updated", { jobId: job.id, fields: ["driver"] });
      },
    },
    "acme.fleet.createJob": {
      params: z.object({
        reference: z.string().trim().min(1),
        date: z.iso.date().optional(),
        driverId: z.string().optional(),
      }),
      creates: JOB_RECORD,
      run: async (_, tx, { params, author, cause }) => {
        await employees.trusted(tx).holdWrites();
        await requireDirect(records, author, "create", [params.driverId ?? null], {
          message: "You may not add this job.",
        });
        const driverId = params.driverId
          ? await existingDriver(employees, tx, params.driverId)
          : null;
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
                await driverChange(employees, tx, null, driverId),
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

/** The driver's employee id; INVALID_INPUT when it names no employee. */
async function existingDriver(employees: Employees, tx: Tx, id: string): Promise<string> {
  const driverId = parseUuid(id);
  if (driverId && (await employees.trusted(tx).read([driverId])).has(driverId)) return driverId;
  throw new ApplicationError("INVALID_INPUT", "The driver is not a person in Broccoli.", [
    { field: "driverId", code: "not_found" },
  ]);
}

/**
 * Refuses with FORBIDDEN unless the author may write jobs about each of these drivers straight
 * away; a driver id that is no id names no one, so only the existence check refuses it.
 */
async function requireDirect(
  records: Records,
  author: SecurityContext,
  action: RecordAction,
  driverIds: readonly (string | null)[],
  { message }: { message: string },
): Promise<void> {
  // A job without a driver is about nobody.
  const subjects: Subject[] = [
    ...new Set(driverIds.flatMap((id) => (id === null ? "public" : (parseUuid(id) ?? [])))),
  ];
  const modes = await records.writeModes(author, JOB, action, subjects);
  // The fleet asks for no approval, so a write that would need one is refused too.
  if (subjects.some((subject) => modes.get(subject) !== "direct")) {
    throw new ApplicationError("FORBIDDEN", message);
  }
}

/** The driver's change with each side's name as it shows now. */
async function driverChange(
  employees: Employees,
  tx: Tx,
  oldValue: string | null,
  newValue: string | null,
): Promise<FieldChange> {
  const ids = [oldValue, newValue].filter((id) => id !== null);
  const found = await employees.trusted(tx).read(ids);
  const label = (id: string | null) => {
    const employee = id && found.get(id);
    return employee ? `${employee.firstName} ${employee.lastName}` : null;
  };
  return {
    field: "driver",
    oldValue,
    oldLabel: label(oldValue),
    newValue,
    newLabel: label(newValue),
  };
}
