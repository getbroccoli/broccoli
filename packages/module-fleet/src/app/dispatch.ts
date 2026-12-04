import type { ManualProcessDeclaration, PageDeclaration } from "@broccoli/sdk/processes";

/** A dispatcher's board: opened from the app menu, it shows the day's jobs, and one job's page on a pick. */
export const dispatchProcess: ManualProcessDeclaration = {
  key: "dispatch",
  trigger: {
    kind: "manual",
    visibility: ["in_app"],
    // For a dispatcher at a desk or a driver on a phone, without the HR menu.
    layout: "full_screen",
    menu: { label: "Dispatch", position: 10 },
  },
  // A link may name one job, such as one shared with a driver.
  subject: { recordType: "acme.fleet.Job" },
  steps: [
    {
      key: "board",
      kind: "page",
      page: "board",
      after: [{ step: "job", when: { result: "back" } }],
      results: ["open"],
      values: { jobId: "/selected/jobId" },
    },
    {
      key: "job",
      kind: "page",
      page: "job",
      after: [{ step: "board", when: { result: "open" } }],
      results: ["back"],
    },
  ],
};

/** Today's jobs, each with its truck, driver and status; picking one opens it. */
export const boardPage: PageDeclaration = {
  id: "board",
  title: "Jobs today",
  catalog: "^0.1.1",
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Jobs today" }, children: ["jobs"] },
      jobs: {
        type: "RecordList",
        props: {
          recordType: "acme.fleet.Job",
          columns: ["truck", "driver", "status"],
          filter: [{ field: "date", from: "$today", to: "$today" }],
          selection: { $bindState: "/selected/jobId" },
        },
        on: { select: { action: "result", params: { code: "open" } } },
      },
    },
  },
};

/** The job picked on the board, as the board's latest visit returned it. */
const PICKED_JOB = {
  recordType: "acme.fleet.Job",
  recordId: { $state: "/steps/board/values/jobId" },
};

/** The picked job: its reference, status, truck, driver and date, and Back to the board. */
export const jobPage: PageDeclaration = {
  id: "job",
  title: "Job",
  catalog: "^0.1.1",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Job" },
        children: ["reference", "status", "details", "back"],
      },
      reference: { type: "Field", props: { ...PICKED_JOB, field: "reference" } },
      status: { type: "Status", props: { ...PICKED_JOB, field: "status" } },
      details: {
        type: "RecordDetail",
        props: { ...PICKED_JOB, fields: ["truck", "driver", "date"] },
      },
      back: {
        type: "Button",
        props: { label: "Back", variant: "secondary" },
        on: { press: { action: "result", params: { code: "back" } } },
      },
    },
  },
};
