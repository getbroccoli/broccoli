import { parseUuid } from "@getbroccoli/sdk";
import type { ManualProcessDeclaration, PageDeclaration } from "@getbroccoli/sdk/processes";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { PermissionObject } from "@getbroccoli/sdk/security";
import { PAGE_CATALOG_VERSION } from "@getbroccoli/web-sdk/pages";

import type { ManualProcessModule } from "../../src/core/processes/domain";

export const boardStep = {
  key: "board",
  kind: "page",
  page: "board",
  after: [{ step: "job", when: { result: "back" } }],
  results: ["open"],
  values: { jobId: "/selected/jobId" },
} as const;
export const jobStep = {
  key: "job",
  kind: "page",
  page: "job",
  after: [{ step: "board", when: { result: "open" } }],
  results: ["back"],
} as const;

export const dispatch: ManualProcessDeclaration = {
  key: "dispatch",
  trigger: { kind: "manual", visibility: ["in_app"], menu: { label: "Dispatch", position: 10 } },
  subject: { recordType: "acme.fleet.Job" },
  steps: [boardStep, jobStep],
};

export const jobList = {
  type: "RecordList",
  props: {
    recordType: "acme.fleet.Job",
    columns: ["truck", "driver", "status"],
    filter: [{ field: "date", from: "$today", to: "$today" }],
  },
};
const selectableJobs = {
  ...jobList,
  props: { ...jobList.props, selection: { $bindState: "/selected/jobId" } },
  on: { select: { action: "result", params: { code: "open" } } },
};

export const selectedJob = {
  recordType: "acme.fleet.Job",
  recordId: { $state: "/steps/board/values/jobId" },
};
export const backButton = {
  type: "Button",
  props: { label: "Back", variant: "secondary" },
  on: { press: { action: "result", params: { code: "back" } } },
};

export function job(overrides: Record<string, unknown> = {}): PageDeclaration {
  return {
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
        reference: { type: "Field", props: { ...selectedJob, field: "reference" } },
        status: { type: "Status", props: { ...selectedJob, field: "status" } },
        details: {
          type: "RecordDetail",
          props: { ...selectedJob, fields: ["truck", "driver", "date"] },
        },
        back: backButton,
        ...overrides,
      },
    },
  };
}

/** A Review page with a button for each result the person can give. */
export function resultPage(id: string, ...results: string[]): PageDeclaration {
  const buttons = Object.fromEntries(
    results.map((code) => [
      code,
      {
        type: "Button",
        props: { label: code },
        on: { press: { action: "result", params: { code } } },
      },
    ]),
  );
  return {
    id,
    title: "Review",
    catalog: PAGE_CATALOG_VERSION,
    spec: {
      root: "back",
      elements: {
        back: { type: "Page", props: { title: "Review" }, children: results },
        ...buttons,
      },
    },
  };
}

export function board(list: unknown = selectableJobs): PageDeclaration {
  return {
    id: "board",
    title: "Jobs today",
    catalog: PAGE_CATALOG_VERSION,
    spec: {
      root: "page",
      elements: {
        page: { type: "Page", props: { title: "Jobs today" }, children: ["list"] },
        list,
      },
    },
  };
}

export function fleet(overrides: Partial<ManualProcessModule> = {}): ManualProcessModule {
  return {
    id: "acme.fleet",
    dependsOn: [],
    recordTypes: fleetTypes,
    processes: [dispatch],
    pages: [board(), job()],
    ...overrides,
  };
}

const jobRegistration = {
  graphqlType: "RecordRow",
  canonicalId: (id: string) => id,
  loadRecords: () => Promise.resolve(new Map()),
  subjectsOf: () => Promise.resolve(new Map()),
  permissions: { object: "acme.fleet.job" as PermissionObject, editableFields: [] },
  port: {
    label: "Job",
    labelPlural: "Jobs",
    title: "reference",
    fields: [
      { name: "reference", label: "Reference", kind: "text", filterable: true },
      { name: "date", label: "Date", kind: "date", filterable: true, sortable: true },
      {
        name: "status",
        label: "Status",
        kind: "choice",
        filterable: true,
        options: [{ id: "planned", label: "Planned" }],
      },
      { name: "truck", label: "Truck", kind: "link", to: "acme.fleet.Truck", filterable: true },
      { name: "driver", label: "Driver", kind: "person", filterable: true },
      { name: "notes", label: "Notes", kind: "text" },
      { name: "description", label: "Description", kind: "markdown" },
      { name: "stops", label: "Stops", kind: "number" },
      { name: "loaded", label: "Loaded", kind: "boolean" },
      { name: "members", label: "Members", kind: "people" },
    ],
    list: () => {
      throw new Error("Unexpected list");
    },
    read: () => {
      throw new Error("Unexpected read");
    },
  },
} as const;

const truckRegistration = {
  ...jobRegistration,
  canonicalId: parseUuid,
  permissions: { object: "acme.fleet.truck" as PermissionObject, editableFields: [] },
  port: {
    ...jobRegistration.port,
    label: "Truck",
    labelPlural: "Trucks",
    title: "plate",
    fields: [{ name: "plate", label: "Plate", kind: "text" }],
  },
} as const;

const fleetTypes: Record<string, RecordTypeRegistration> = {
  "acme.fleet.Job": {
    ...jobRegistration,
    processes: { employeeFields: ["driver"], readSubjects: jobRegistration.subjectsOf },
  },
  "acme.fleet.Truck": truckRegistration,
};
const garageTypes: Record<string, RecordTypeRegistration> = {
  "acme.garage.Truck": {
    ...truckRegistration,
    permissions: { object: "acme.garage.truck" as PermissionObject, editableFields: [] },
  },
};
export const garage = { id: "acme.garage", dependsOn: [], recordTypes: garageTypes };
