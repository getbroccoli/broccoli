import type { AppPageDeclaration } from "@getbroccoli/sdk/module";
import { expect, it } from "vitest";
import { z } from "zod";

import { fleet, garage } from "#test/support";

import { type AppPageModule, checkAppPages } from "./checkAppPages";

const startJob = {
  params: z.object({ jobId: z.string() }),
  shownWhen: {
    recordType: "acme.fleet.Job",
    recordIdParam: "jobId",
    field: "status",
    values: ["planned"],
  },
  run: () => Promise.resolve(),
};

const job = {
  path: "/jobs/:job",
  frame: "app",
  params: { job: { recordType: "acme.fleet.Job" } },
  catalog: "^0.1.49",
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Job" }, children: ["start"] },
      start: {
        type: "Button",
        props: {
          label: "Start",
          shownWhen: {
            recordType: "acme.fleet.Job",
            recordId: { $state: "/route/job/id" },
            field: "status",
            values: ["planned"],
          },
        },
        on: {
          press: {
            action: "call",
            params: { name: "acme.fleet.startJob", values: { jobId: { $state: "/route/job/id" } } },
          },
        },
        children: [],
      },
    },
  },
} satisfies AppPageDeclaration;

const selectedJobs = {
  path: "/jobs/selected/:jobs",
  frame: "app",
  params: { jobs: { recordType: "acme.fleet.Job", many: true } },
  catalog: "^0.1.49",
  spec: { root: "page", elements: { page: { type: "Page", props: { title: "Jobs" } } } },
} satisfies AppPageDeclaration;

function fleetPages(
  appPages: readonly AppPageDeclaration[],
  action: object = startJob,
): AppPageModule {
  return {
    ...fleet({ processes: [], pages: [] }),
    appPages,
    pageActions: { "acme.fleet.startJob": action as typeof startJob },
  };
}

function refusal(module: AppPageModule) {
  try {
    checkAppPages([module, garage]);
  } catch (error) {
    return (error as Error).message;
  }
  return null;
}

it("keeps a button and an action shown while a record's field holds given values", () => {
  expect(refusal(fleetPages([job]))).toBeNull();
});

it("refuses a button shown while a field its record type does not describe holds values", () => {
  const start = job.spec.elements.start;
  const shownWhen = { ...start.props.shownWhen, field: "missing" };
  const page = {
    ...job,
    spec: {
      ...job.spec,
      elements: { ...job.spec.elements, start: { ...start, props: { ...start.props, shownWhen } } },
    },
  };

  expect(refusal(fleetPages([page]))).toBe(
    "Module acme.fleet: page /jobs/:job element start shows field missing, which acme.fleet.Job does not describe.",
  );
});

it("refuses a button shown while its field holds an option it does not offer", () => {
  const start = job.spec.elements.start;
  const shownWhen = { ...start.props.shownWhen, values: ["Planned"] };
  const page = {
    ...job,
    spec: {
      ...job.spec,
      elements: { ...job.spec.elements, start: { ...start, props: { ...start.props, shownWhen } } },
    },
  };

  expect(refusal(fleetPages([page]))).toBe(
    "Module acme.fleet: page /jobs/:job element start is shown while field status holds Planned, which it does not offer.",
  );
});

it.each([
  [
    { field: "missing" },
    "registers page action acme.fleet.startJob shown while field missing holds values, which acme.fleet.Job does not describe",
  ],
  [
    { values: [] },
    "registers page action acme.fleet.startJob shown while field status holds no values",
  ],
  [
    { values: ["Planned"] },
    "registers page action acme.fleet.startJob shown while field status holds Planned, which it does not offer",
  ],
  [
    { field: "notes" },
    "registers page action acme.fleet.startJob shown by field notes, which is no choice or link",
  ],
  [
    { recordIdParam: "jobID" },
    "registers page action acme.fleet.startJob shown by the record its param jobID names, which its params lack",
  ],
  [
    { recordType: "acme.garage.Truck" },
    "registers page action acme.fleet.startJob shown by a record of type acme.garage.Truck, which has no record port in the module or a module it depends on",
  ],
])("refuses an action shown by %o", (rule, problem) => {
  const action = { ...startJob, shownWhen: { ...startJob.shownWhen, ...rule } };

  expect(refusal(fleetPages([job], action))).toBe(`Module acme.fleet: ${problem}.`);
});

it("reads a param listing records by id", () => {
  const [page] = checkAppPages([fleetPages([selectedJobs])]);

  expect(page?.recordParams).toEqual({
    jobs: { recordType: "acme.fleet.Job", field: null, label: "Job", many: true },
  });
});

it("refuses a param listing records by a field", () => {
  const params = { jobs: { recordType: "acme.fleet.Job", field: "reference", many: true } };

  expect(refusal(fleetPages([{ ...selectedJobs, params }]))).toBe(
    "Module acme.fleet: page /jobs/selected/:jobs lists param jobs by field reference, which a param listing records cannot; it lists them by id.",
  );
});
