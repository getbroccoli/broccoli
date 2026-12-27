import { expect, it } from "vitest";
import { z } from "zod";

import type { CheckedActionStep, CheckedPageStep } from "./pageSteps";
import { moduleProcessFieldUses } from "./recordFields";

it("lists the custom fields a module process assigns to and writes", () => {
  const uses = moduleProcessFieldUses(
    [{ moduleId: "acme.fleet", key: "dispatch", subjectRecordType: "acme.fleet.Job", steps }],
    actions,
  );

  expect(uses).toEqual([
    {
      processKey: "acme.fleet/dispatch",
      recordTypes: ["acme.fleet.Job"],
      dateFields: [],
      employeeFields: ["custom.owner", "custom.manager"],
      customFields: ["custom.warrantyEnd"],
    },
  ]);
});

it("lists no person field for a page the person running the process answers", () => {
  const [uses] = moduleProcessFieldUses(
    [
      {
        moduleId: "acme.fleet",
        key: "dispatch",
        subjectRecordType: null,
        steps: [{ ...review, assignee: null }],
      },
    ],
    actions,
  );

  expect(uses!.employeeFields).toEqual([]);
});

const review: CheckedPageStep = {
  key: "review",
  page: {
    title: "Review",
    spec: {
      root: "page",
      elements: { page: { type: "Page", props: { title: "Review" }, children: [] } },
    },
  },
  next: { save: "save" },
  values: {},
  assignee: {
    kind: "record_employee",
    field: "custom.owner",
    otherwise: { kind: "record_employee", field: "coordinator" },
  },
};

const save: CheckedActionStep = {
  key: "save",
  action: { name: "test.set_fields", params: { values: { "custom.warrantyEnd": "2027-03-01" } } },
  next: "notify",
};

const notify: CheckedActionStep = {
  key: "notify",
  action: { name: "test.notify", params: {} },
  next: null,
};

const steps = [review, save, notify];

const actions = {
  "test.set_fields": {
    params: z.object({ values: z.record(z.string(), z.string()) }),
    run: () => Promise.resolve(),
    customFieldsOf: (params: unknown) => Object.keys((params as { values: object }).values),
  },
  "test.notify": {
    params: z.object({}),
    run: () => Promise.resolve(),
    employeeFieldsOf: () => ["custom.manager", "custom.owner"],
  },
};
