import { z } from "zod";
import type {
  EventProcessDeclaration,
  PageDeclaration,
  TriggeringEventRegistration,
} from "@broccoli/sdk/processes";

/** A job's update starts a process about that job, with the update as it concerns the job. */
export const jobUpdated: TriggeringEventRegistration = {
  recordType: "acme.fleet.Job",
  recordIds: (payload) => [z.object({ jobId: z.string() }).parse(payload).jobId],
  payloadFor: (payload) => payload,
};

/**
 * A job given a driver becomes their journey: a task that opens the job on a full screen, where
 * Finished marks the job done and Problem ends the journey with the job as it was. Giving the job
 * another driver moves the journey to them; taking the driver away ends it.
 */
export const journeyProcess: EventProcessDeclaration = {
  key: "job-journey",
  trigger: {
    kind: "on_event",
    event: "acme.fleet.job_updated",
    when: { field: "fields", in: ["driver"] },
    // For a driver on a phone, without the HR menu.
    layout: "full_screen",
  },
  subject: { recordType: "acme.fleet.Job" },
  steps: [
    {
      key: "journey",
      kind: "page",
      page: "journey",
      assignee: { kind: "record_employee", field: "driver" },
      results: ["finished", "problem"],
    },
    {
      key: "finish",
      kind: "action",
      after: [{ step: "journey", when: { result: "finished" } }],
      action: {
        name: "acme.fleet.setJobStatus",
        params: { jobId: { $run: "subject" }, status: "done" },
      },
    },
  ],
};

const RUN_JOB = { recordType: "acme.fleet.Job", recordId: { $state: "/run/subject" } };

/** The driver's job: what and when, with Finished and Problem. */
export const journeyPage: PageDeclaration = {
  id: "journey",
  title: "Journey",
  catalog: "^0.1.2",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Journey" },
        children: ["reference", "status", "details", "finished", "problem"],
      },
      reference: { type: "Field", props: { ...RUN_JOB, field: "reference" } },
      status: { type: "Status", props: { ...RUN_JOB, field: "status" } },
      details: { type: "RecordDetail", props: { ...RUN_JOB, fields: ["truck", "date"] } },
      finished: {
        type: "Button",
        props: { label: "Finished" },
        on: { press: { action: "result", params: { code: "finished" } } },
      },
      problem: {
        type: "Button",
        props: { label: "Problem", variant: "secondary" },
        on: { press: { action: "result", params: { code: "problem" } } },
      },
    },
  },
};
