import { z } from "zod";
import { ApplicationError, parseUuid } from "@broccoli/sdk";
import type { ProcessActionRegistration } from "@broccoli/sdk/processes";
import type { Records } from "@broccoli/sdk/records";

import { JOB_STATUSES, jobRepository } from "../db";

/**
 * Sets a job's status, as its driver does from their journey: runs as Broccoli but only for an
 * author who can read the job, checked before the lock and again under it; names the author in
 * the job's history and publishes its event once the change commits. The same status changes
 * nothing.
 */
export function setJobStatus(records: Records): ProcessActionRegistration<SetJobStatus> {
  return {
    params: z.object({ jobId: z.string(), status: z.enum(JOB_STATUSES) }),
    run: async (_, tx, { params, author, cause }) => {
      const jobId = parseUuid(params.jobId);
      const scope = await author.recordScope("acme.fleet.job", "read");
      const [readable] = jobId ? await jobRepository(tx).findByIds([jobId], scope) : [];
      const [locked] = readable ? await jobRepository(tx).lockByIds([readable.id]) : [];
      // Again under the lock: a driver change committed while it waited can take the job out of scope.
      const [job] = locked ? await jobRepository(tx).findByIds([locked.id], scope) : [];
      // The same refusal for a job the author cannot read as for one that does not exist.
      if (!job) throw new ApplicationError("NOT_FOUND", "There is no such job.");
      if (job.status === params.status) return;
      await jobRepository(tx).setStatus(job.id, params.status);
      await records.trusted(tx).appendHistory(author, {
        recordType: "acme.fleet.Job",
        operation: "UPDATED",
        cause,
        records: [
          {
            recordId: job.id,
            changes: [{ field: "status", oldValue: job.status, newValue: params.status }],
          },
        ],
      });
      tx.publish("acme.fleet.job_updated", { jobId: job.id, fields: ["status"] });
    },
  };
}

type SetJobStatus = { jobId: string; status: (typeof JOB_STATUSES)[number] };
