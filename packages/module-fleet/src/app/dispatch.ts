import type { ManualProcessDeclaration, PageDeclaration } from "@broccoli/sdk/processes";

/** A dispatcher's board: opened from the app menu, it shows the day's jobs. */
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
  steps: [{ key: "board", kind: "page", page: "board" }],
};

/** Today's jobs, each with its truck, driver and status. */
export const boardPage: PageDeclaration = {
  id: "board",
  title: "Jobs today",
  catalog: "^0.1.0",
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
        },
      },
    },
  },
};
