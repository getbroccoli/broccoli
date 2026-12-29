import { jsonb, pgTable } from "@getbroccoli/sdk/db";
import type { AppPageDeclaration } from "@getbroccoli/sdk/module";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { PermissionObject } from "@getbroccoli/sdk/security";
import { expect, it } from "vitest";

import { fleet } from "#test/support";

import { type AppPageModule, checkAppPages } from "./checkAppPages";

const jobs = {
  path: "/jobs",
  frame: "app",
  menu: { label: "Jobs", position: 10 },
  catalog: "^0.1.5",
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Jobs" }, children: ["list"] },
      list: {
        type: "RecordList",
        props: {
          recordType: "acme.fleet.Job",
          columns: ["reference"],
          selection: { $bindState: "/selected/job" },
          selectionField: "reference",
        },
        on: {
          select: {
            action: "navigate",
            params: { page: "/jobs/:job", params: { job: { $state: "/selected/job" } } },
          },
        },
        children: [],
      },
    },
  },
} satisfies AppPageDeclaration;

const fleetTypes = fleet().recordTypes!;

const jobFields = pgTable("fleet_jobs", { fields: jsonb("fields") });

const withCustomFieldsOnJobs: Record<string, RecordTypeRegistration> = {
  ...fleetTypes,
  "acme.fleet.Job": {
    ...fleetTypes["acme.fleet.Job"]!,
    customFields: {
      label: "Jobs",
      builtInFields: fleetTypes["acme.fleet.Job"]!.port!.fields,
      hasList: false,
      read: () => Promise.resolve(new Map()),
      column: jobFields.fields,
    },
  },
};

function jobDetail(fields: string[]): AppPageDeclaration {
  return {
    path: "/jobs/:job",
    frame: "app",
    params: { job: { recordType: "acme.fleet.Job", field: "reference" } },
    catalog: "^0.1.5",
    spec: {
      root: "page",
      elements: {
        page: { type: "Page", props: { title: "Job" }, children: ["details"] },
        details: {
          type: "RecordDetail",
          props: { recordType: "acme.fleet.Job", recordId: { $state: "/route/job/id" }, fields },
          children: [],
        },
      },
    },
  };
}

function refusal(appPages: AppPageDeclaration[], recordTypes = fleetTypes) {
  const module: AppPageModule = { ...fleet({ processes: [], pages: [] }), recordTypes, appPages };
  try {
    checkAppPages([module]);
  } catch (error) {
    return (error as Error).message;
  }
  return null;
}

it("accepts a custom field in the details of a record type that takes custom fields", () => {
  const pages = [jobs, jobDetail(["reference", "custom.warrantyEnd"])];

  expect(refusal(pages, withCustomFieldsOnJobs)).toBeNull();
});

it("refuses a custom field in the details of a record type that takes none", () => {
  expect(refusal([jobs, jobDetail(["custom.warrantyEnd"])])).toBe(
    "Module acme.fleet: page /jobs/:job element details shows field custom.warrantyEnd, which acme.fleet.Job does not describe.",
  );
});

it("refuses a custom field as a list column, even on a record type that takes custom fields", () => {
  const spec = structuredClone(jobs.spec);
  spec.elements.list.props.columns = ["reference", "custom.warrantyEnd"];

  expect(refusal([{ ...jobs, spec }, jobDetail(["reference"])], withCustomFieldsOnJobs)).toBe(
    "Module acme.fleet: page /jobs element list shows field custom.warrantyEnd, which acme.fleet.Job does not describe.",
  );
});

it("refuses a custom field name a Settings field cannot have in the details", () => {
  const pages = [jobs, jobDetail(["custom.Bad-Name"])];

  expect(refusal(pages, withCustomFieldsOnJobs)).toBe(
    "Module acme.fleet: page /jobs/:job element details shows field custom.Bad-Name, which acme.fleet.Job does not describe.",
  );
});

/** The job's page with a module field in its details and in a form that saves each change. */
function jobWithModuleField(field: string): AppPageDeclaration {
  const page = jobDetail(["reference", field]);
  const spec = structuredClone(page.spec) as {
    elements: Record<string, unknown> & { page: { children: string[] } };
  };
  spec.elements.page.children.push("form");
  spec.elements.form = {
    type: "RecordForm",
    props: {
      recordType: "acme.fleet.Job",
      recordId: { $state: "/route/job/id" },
      fields: [field],
      state: { $bindState: "/edit" },
    },
    on: { change: { action: "saveField" } },
    children: [],
  };
  return { ...page, spec };
}

function moduleFieldRefusal(page: AppPageDeclaration, on: string) {
  const module: AppPageModule = {
    ...fleet({ processes: [], pages: [] }),
    recordTypes: withStoredJobs,
    fields: [{ id: "acme.fleet.vin", on, type: "text", label: "VIN", position: 10 }],
    appPages: [jobs, page],
  };
  try {
    checkAppPages([module]);
  } catch (error) {
    return (error as Error).message;
  }
  return null;
}

const job = withCustomFieldsOnJobs["acme.fleet.Job"]!;
if (!("permissions" in job)) throw new Error("Expected a scoped record type");

/** Jobs that take custom fields and keep storage, so a form may save each change. */
const withStoredJobs: Record<string, RecordTypeRegistration> = {
  ...withCustomFieldsOnJobs,
  "acme.fleet.Job": {
    ...job,
    port: {
      ...job.port!,
      object: "acme.fleet.job" as PermissionObject,
      storage: { table: jobFields, id: jobFields.fields, columns: {} },
    },
  },
};

it("accepts a field its module declares on the record type in details and a saving form", () => {
  expect(moduleFieldRefusal(jobWithModuleField("acme.fleet.vin"), "acme.fleet.Job")).toBeNull();
});

it("accepts the fields admins add, by one name, in details and a saving form", () => {
  expect(moduleFieldRefusal(jobWithModuleField("custom.*"), "acme.fleet.Job")).toBeNull();
});

it("refuses the fields admins add on a record type that takes no custom fields", () => {
  expect(refusal([jobs, jobDetail(["custom.*"])])).toBe(
    "Module acme.fleet: page /jobs/:job element details shows field custom.*, which acme.fleet.Job does not describe.",
  );
});

it("refuses a module field declared on another record type", () => {
  expect(moduleFieldRefusal(jobWithModuleField("acme.fleet.vin"), "Employee")).toBe(
    "Module acme.fleet: page /jobs/:job element details shows field acme.fleet.vin, which acme.fleet.Job does not describe.",
  );
});
