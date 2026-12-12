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

const recordType = "acme.fleet.Job";
const jobs = pgTable("jobs", { id: uuid().primaryKey(), reference: text().notNull() });
const registration = fleet().recordTypes![recordType]!;
const jobPort = {
  ...registration.port!,
  object: "acme.fleet.job" as PermissionObject,
  storage: { table: jobs, id: jobs.id, columns: { reference: jobs.reference } },
};
const fleetWithStorage = fleet({
  recordTypes: { [recordType]: { ...registration, port: jobPort } },
});

function editJob(recordId?: { $state: string }): AppPageDeclaration {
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
            fields: ["reference"],
            state: { $bindState: "/edit" },
          },
          on: { change: { action: "saveField" } },
        },
      },
    },
  };
}
