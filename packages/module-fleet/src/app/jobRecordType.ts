import { parseUuid } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";
import {
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordTypeRegistration,
} from "@broccoli/sdk/records";

import { fleetJobs, type Job, JOB_STATUSES, jobRepository } from "../db";

/** Jobs' permission object; a job's subject is its driver. */
const JOB = "acme.fleet.job";

/**
 * A job as a record type: about its driver, so a driver reads their own jobs and, as for every
 * record about nobody, the jobs without a driver; listed and read through the record port, and
 * dated and staffed for processes.
 */
export function jobRecordType(orm: Orm, employees: Employees): RecordTypeRegistration {
  const jobs = jobRepository(orm);
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await jobs.findByIds(ids)).map((job) => [job.id, jobRecord(job)])),
    subjectsOf: async (ids) =>
      new Map((await jobs.findByIds(ids)).map(({ id, driverId }) => [id, driverId ?? "public"])),
    permissions: { object: JOB, editableFields: ["driver"] },
    port: {
      label: "Job",
      labelPlural: "Jobs",
      title: "reference",
      fields: JOB_FIELDS,
      list: (ctx, args) =>
        listRecords(ctx, args, {
          db: orm,
          table: fleetJobs,
          id: fleetJobs.id,
          title: fleetJobs.reference,
          scope: { object: JOB, subject: fleetJobs.driverId },
          fields: JOB_FIELDS,
          columns: {
            reference: fleetJobs.reference,
            truck: fleetJobs.truckId,
            driver: fleetJobs.driverId,
            dispatcher: fleetJobs.dispatcherId,
            date: fleetJobs.date,
            status: fleetJobs.status,
          },
          toRecord: jobRecord,
        }),
      read: async (ctx, ids) => {
        const found = await jobs.findByIds(ids, await ctx.recordScope(JOB, "read"));
        return new Map(found.map((job) => [job.id, jobRecord(job)]));
      },
    },
    processes: {
      readSubjects: async (tx, ids) =>
        new Map(
          (await jobRepository(tx).findByIds(jobIds(ids))).map(({ id, driverId }) => [
            id,
            driverId,
          ]),
        ),
      dateFields: ["date"],
      findByDateBetween: async (tx, { from, until, recordIds }) => {
        // Before the jobs, as deleting an employee takes employee writes before it clears their jobs' driver.
        if (recordIds) await employees.trusted(tx).holdWrites();
        return jobRepository(tx).findDatesBetween(from, until, recordIds && jobIds(recordIds));
      },
      employeeFields: ["driver", "dispatcher"],
      readEmployees: async (tx, id) => {
        const [job] = await jobRepository(tx).findByIds(jobIds([id]));
        return job ? { driver: job.driverId, dispatcher: job.dispatcherId } : null;
      },
    },
  };
}

const STATUS_LABELS: Record<(typeof JOB_STATUSES)[number], string> = {
  planned: "Planned",
  driving: "Driving",
  done: "Done",
};

const STATUS_OPTIONS = JOB_STATUSES.map((id) => ({ id, label: STATUS_LABELS[id] }));

const JOB_FIELDS: FieldDescription[] = [
  { name: "reference", label: "Reference", kind: "text", filterable: true },
  { name: "truck", label: "Truck", kind: "link", to: "acme.fleet.Truck", filterable: true },
  { name: "driver", label: "Driver", kind: "person", filterable: true },
  { name: "dispatcher", label: "Dispatcher", kind: "person", filterable: true },
  { name: "date", label: "Date", kind: "date", filterable: true, sortable: true },
  { name: "status", label: "Status", kind: "choice", options: STATUS_OPTIONS, filterable: true },
];

function jobRecord(job: Job): PortRecord {
  return {
    id: job.id,
    title: job.reference,
    values: {
      reference: job.reference,
      truck: job.truckId,
      driver: job.driverId,
      dispatcher: job.dispatcherId,
      date: job.date,
      status: job.status,
    },
  };
}

function jobIds(ids: readonly string[]): string[] {
  return ids.flatMap((id) => parseUuid(id) ?? []);
}
