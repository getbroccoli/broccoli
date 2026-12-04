import type { ManualProcessDeclaration, PageDeclaration } from "@broccoli/sdk/processes";

/**
 * A dispatcher's board: opened from the app menu, it shows the day's jobs, one job's page on a pick,
 * and from there a form that saves the job's new driver and shows the board again.
 */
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
      after: [{ step: "job", when: { result: "back" } }, "save"],
      results: ["open"],
      values: { jobId: "/selected/jobId" },
    },
    {
      key: "job",
      kind: "page",
      page: "job",
      after: [
        { step: "board", when: { result: "open" } },
        { step: "reassign", when: { result: "back" } },
      ],
      results: ["back", "reassign"],
    },
    {
      key: "reassign",
      kind: "page",
      page: "reassign",
      after: [{ step: "job", when: { result: "reassign" } }],
      results: ["save", "back"],
      values: { driver: "/form/driver" },
    },
    {
      key: "save",
      kind: "action",
      after: [{ step: "reassign", when: { result: "save" } }],
      action: {
        name: "acme.fleet.reassignJob",
        params: {
          jobId: { $step: "board.values.jobId" },
          driverId: { $step: "reassign.values.driver" },
        },
      },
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

/** The picked job: its reference, status, truck, driver and date, Reassign for those who may change it, and Back. */
export const jobPage: PageDeclaration = {
  id: "job",
  title: "Job",
  catalog: "^0.1.2",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Job" },
        children: ["reference", "status", "details", "reassign", "back"],
      },
      reference: { type: "Field", props: { ...PICKED_JOB, field: "reference" } },
      status: { type: "Status", props: { ...PICKED_JOB, field: "status" } },
      details: {
        type: "RecordDetail",
        props: { ...PICKED_JOB, fields: ["truck", "driver", "date"] },
      },
      reassign: {
        type: "Button",
        props: { label: "Reassign", requires: { ...PICKED_JOB, access: "update" } },
        on: { press: { action: "result", params: { code: "reassign" } } },
      },
      back: {
        type: "Button",
        props: { label: "Back", variant: "secondary" },
        on: { press: { action: "result", params: { code: "back" } } },
      },
    },
  },
};

/** The picked job's driver in a form: Save gives it to the job, Back leaves it as it was. */
export const reassignPage: PageDeclaration = {
  id: "reassign",
  title: "Reassign job",
  catalog: "^0.1.2",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Reassign job" },
        children: ["reference", "form", "save", "back"],
      },
      reference: { type: "Field", props: { ...PICKED_JOB, field: "reference" } },
      form: {
        type: "RecordForm",
        props: { ...PICKED_JOB, fields: ["driver"], state: { $bindState: "/form" } },
      },
      save: {
        type: "Button",
        props: { label: "Save" },
        // Shown once the form holds the job's values, so a Save cannot clear what it never loaded.
        visible: { $state: "/form" },
        on: { press: { action: "result", params: { code: "save" } } },
      },
      back: {
        type: "Button",
        props: { label: "Back", variant: "secondary" },
        on: { press: { action: "result", params: { code: "back" } } },
      },
    },
  },
};
