import type { AppPageDeclaration } from "@getbroccoli/sdk/module";
import type { RecordCreate } from "@getbroccoli/sdk/records";
import { pgTable, text, uuid } from "@getbroccoli/sdk/db";
import { expect, it } from "vitest";

import { fleet } from "#test/support";

import { checkAppPages } from "./checkAppPages";

it("accepts a button that creates a record from its form", () => {
  expect(() => checkFleet(newJob(["reference", "status"]))).not.toThrow();
});

it("refuses a form with a field the create does not take", () => {
  expect(() => checkFleet(newJob(["reference", "driver"]))).toThrow(
    "page /jobs element add creates a Job with field driver, which its create does not take",
  );
});

it("refuses an input the create does not take", () => {
  const page = newJob([], undefined, recordType, undefined, {
    type: "InputForm",
    props: {
      state: { $bindState: "/draft" },
      inputs: [{ name: "driver", label: "Driver", kind: "text" }],
    },
  });

  expect(() => checkFleet(page)).toThrow(
    "page /jobs element add creates a Job with field driver, which its create does not take",
  );
});

it("refuses a value for a field the create does not take", () => {
  expect(() => checkFleet(newJob(["reference"], { driver: { $state: "/me" } }))).toThrow(
    "page /jobs element add creates a Job with field driver, which its create does not take",
  );
});

it("refuses creating a record type that declares no create", () => {
  expect(() => checkAppPages([{ ...fleet(), appPages: [newJob(["reference"])] }])).toThrow(
    "page /jobs element add creates a Job, but acme.fleet.Job declares no create",
  );
});

it("refuses creating a record type the module does not reach", () => {
  const page = newJob(["reference"], {}, "acme.payroll.Payslip");

  expect(() => checkFleet(page)).toThrow(
    "page /jobs element add creates a record of type acme.payroll.Payslip, which",
  );
});

it("refuses opening a page its module lacks after the create", () => {
  const page = newJob(["reference"], { $state: "/draft" }, recordType, "/jobs/:job");

  expect(() => checkFleet(page)).toThrow(
    "page /jobs element add opens page /jobs/:job, which its module does not declare",
  );
});

const recordType = "acme.fleet.Job";

function checkFleet(page: AppPageDeclaration) {
  const module = fleet();
  const job = module.recordTypes![recordType]!;
  const jobs = pgTable("fleet_jobs", {
    id: uuid("id").primaryKey(),
    reference: text("reference").notNull(),
    status: text("status"),
  });
  const create: RecordCreate = { fields: ["reference", "status"] };
  const storage = {
    table: jobs,
    id: jobs.id,
    columns: { reference: jobs.reference, status: jobs.status },
  };
  const recordTypes = {
    ...module.recordTypes,
    [recordType]: { ...job, create, port: { ...job.port!, storage } },
  } as typeof module.recordTypes;
  checkAppPages([{ ...module, recordTypes, appPages: [page] }]);
}

function newJob(
  fields: string[],
  values: Record<string, unknown> = { $state: "/draft" },
  created: string = recordType,
  opens?: string,
  form: object = {
    type: "RecordForm",
    props: { recordType, fields, state: { $bindState: "/draft" } },
  },
): AppPageDeclaration {
  const then = opens && { navigate: { page: opens, params: { job: { $result: "id" } } } };
  return {
    path: "/jobs",
    frame: "app",
    catalog: "^0.1.90",
    spec: {
      root: "page",
      elements: {
        page: { type: "Page", props: { title: "Jobs" }, children: ["form", "add"] },
        form,
        add: {
          type: "Button",
          props: { label: "Add job" },
          on: {
            press: {
              action: "createRecord",
              params: { recordType: created, values, ...(then && { then }) },
            },
          },
        },
      },
    },
  };
}
