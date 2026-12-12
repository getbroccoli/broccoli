import { pgTable, text, uuid } from "@getbroccoli/sdk/db";
import type { AppPageDeclaration } from "@getbroccoli/sdk/module";
import type { PermissionObject } from "@getbroccoli/sdk/security";
import { expect, it } from "vitest";

import { fleet } from "#test/support";

import { checkAppPages } from "./checkAppPages";

it("accepts saveField for a record with storage", () => {
  const page = editJob({ $state: "/route/job/id" });

  expect(() => checkAppPages([{ ...fleetWithStorage, appPages: [page] }])).not.toThrow();
});

it("refuses saveField on a form without a record id", () => {
  const page = editJob();

  expect(() => checkAppPages([{ ...fleetWithStorage, appPages: [page] }])).toThrow(
    new Error(
      "Module acme.fleet: page /jobs/:job element form binds change to saveField, which needs recordId.",
    ),
  );
});

it("refuses saveField for a record type without storage", () => {
  const page = editJob({ $state: "/route/job/id" });

  expect(() => checkAppPages([{ ...fleet(), appPages: [page] }])).toThrow(
    new Error(
      "Module acme.fleet: page /jobs/:job element form runs saveField for record type acme.fleet.Job, which has no storage.",
    ),
  );
});

it("refuses saveField on a form with a read-only field", () => {
  const page = editJob({ $state: "/route/job/id" }, ["reference", "assignedBy"]);

  expect(() => checkAppPages([{ ...fleetWithStorage, appPages: [page] }])).toThrow(
    new Error(
      "Module acme.fleet: page /jobs/:job element form binds change to saveField for field assignedBy, which Job's updates can't change.",
    ),
  );
});

it("accepts saveField on a list of a record type with storage", () => {
  const page = listJobs({ action: "saveField" });

  expect(() => checkAppPages([{ ...fleetWithStorage, appPages: [page] }])).not.toThrow();
});

it("refuses saveField on a list of a record type without storage", () => {
  const page = listJobs({ action: "saveField" });

  expect(() => checkAppPages([{ ...fleet(), appPages: [page] }])).toThrow(
    "binds change to saveField, but acme.fleet.Job keeps no storage Broccoli can save",
  );
});

it("refuses navigate on a list's change event", () => {
  const page = listJobs({ action: "navigate", params: { page: "/jobs", params: {} } });

  expect(() => checkAppPages([{ ...fleetWithStorage, appPages: [page] }])).toThrow(
    "binds change to navigate, which a list can't run; bind saveField",
  );
});

const recordType = "acme.fleet.Job";
const jobs = pgTable("jobs", {
  id: uuid().primaryKey(),
  reference: text().notNull(),
  assignedById: uuid("assigned_by_id"),
});
const registration = fleet().recordTypes![recordType]!;
if (!("permissions" in registration)) throw new Error("Expected a scoped record type");
const jobPort = {
  ...registration.port!,
  object: "acme.fleet.job" as PermissionObject,
  fields: [
    ...registration.port!.fields,
    { name: "assignedBy", label: "Assigned by", kind: "person" as const },
  ],
  storage: {
    table: jobs,
    id: jobs.id,
    columns: { reference: jobs.reference, assignedBy: jobs.assignedById },
  },
};
const fleetWithStorage = fleet({
  recordTypes: {
    [recordType]: {
      ...registration,
      permissions: { ...registration.permissions, editableFields: ["reference"] },
      port: jobPort,
    },
  },
});

function editJob(recordId?: { $state: string }, fields = ["reference"]): AppPageDeclaration {
  return {
    path: "/jobs/:job",
    frame: "app",
    params: { job: { recordType, field: "reference" } },
    catalog: "^0.1.5",
    spec: {
      root: "form",
      elements: {
        form: {
          type: "RecordForm",
          props: {
            recordType,
            ...(recordId && { recordId }),
            fields,
            state: { $bindState: "/edit" },
          },
          on: { change: { action: "saveField" } },
        },
      },
    },
  };
}

function listJobs(change: object): AppPageDeclaration {
  return {
    path: "/jobs",
    frame: "app",
    catalog: "^0.1.5",
    spec: {
      root: "list",
      elements: {
        list: {
          type: "RecordList",
          props: { recordType, columns: ["reference"] },
          on: { change },
        },
      },
    },
  };
}
