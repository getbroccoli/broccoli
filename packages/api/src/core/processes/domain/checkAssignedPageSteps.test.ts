import { expect, it } from "vitest";
import type {
  EventProcessDeclaration,
  PageStepDeclaration,
  ProcessDeclaration,
} from "@getbroccoli/sdk/processes";

import { board, boardStep, dispatch, fleet, jobStep } from "#test/support";
import { checkManualProcesses } from "./index";

it("allows Dispatch to hand the job to its driver and return to the unassigned board", () => {
  const steps = [boardStep, { ...jobStep, assignee: driver }];
  expect(check({ ...dispatch, steps })).toMatchObject([
    {
      steps: [
        { assignee: null, next: { open: "job" } },
        { assignee: driver, next: { back: "board" } },
      ],
    },
  ]);
});

it("checks an event process whose page is assigned to the driver", () => {
  expect(check(journey)).toMatchObject([{ steps: [{ key: "journey", assignee: driver }] }]);
});

it("refuses an event page without an assignee", () => {
  expect(() => check({ ...journey, steps: [{ ...page, assignee: undefined }] })).toThrow(
    refusal(
      "step journey needs an assignee, as a process started on an event has nobody running it",
    ),
  );
});

it("refuses an event that cannot trigger processes", () => {
  expect(() =>
    check({ ...journey, trigger: { kind: "on_event", event: "acme.fleet.job_moved" } }),
  ).toThrow(refusal("starts on event acme.fleet.job_moved, which cannot trigger a process"));
});

it("refuses a subject that differs from the event's record type", () => {
  expect(() => check({ ...journey, subject: { recordType: "acme.fleet.Truck" } })).toThrow(
    refusal(
      "names subject record type acme.fleet.Truck, but event acme.fleet.job_updated is about acme.fleet.Job",
    ),
  );
});

it.each([
  { kind: "record_employee", field: "notes" },
  { kind: "subject", otherwise: { kind: "record_employee", field: "notes" } },
] satisfies PageStepDeclaration["assignee"][])(
  "refuses an unlisted employee field in %j",
  (assignee) => {
    expect(() => check({ ...journey, steps: [{ ...page, assignee }] })).toThrow(
      refusal(
        "step journey assigns to field notes, which acme.fleet.Job does not list as an employee field",
      ),
    );
  },
);

it("requires a manual process assigning a record field to name its subject", () => {
  expect(() =>
    check({ ...dispatch, subject: undefined, steps: [{ ...page, key: "review" }] }),
  ).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step review assigns to a record's field, but the process names no subject record type.",
    ),
  );
});

it("refuses an assigned page without a result to finish its task", () => {
  expect(() => check({ ...journey, steps: [{ ...page, page: "quiet", results: [] }] })).toThrow(
    refusal("step journey has no result, which its task needs to be done"),
  );
});

it("refuses a resultless page reached after an assigned page", () => {
  const steps = [
    { ...page, key: "assigned" },
    { ...page, page: "quiet", assignee: undefined, after: ["assigned"], results: [] },
  ];
  expect(() => check({ ...dispatch, key: journey.key, steps })).toThrow(
    refusal("step journey has no result, which its task needs to be done"),
  );
});

it("allows a menu page without results", () => {
  expect(
    check({ ...dispatch, steps: [{ ...page, page: "quiet", assignee: undefined, results: [] }] }),
  ).toHaveLength(1);
});

it("refuses an assigned page that gives none of its declared results", () => {
  expect(() => check({ ...journey, key: "journey", steps: [{ ...page, page: "quiet" }] })).toThrow(
    refusal(
      "step journey's page gives none of its results, which its task needs to be done",
      "journey",
    ),
  );
});

it("allows an assigned page that gives one of several declared results", () => {
  expect(check({ ...journey, steps: [{ ...page, results: ["back", "finish"] }] })).toHaveLength(1);
});

const driver = { kind: "record_employee", field: "driver" } as const;
const page = {
  kind: "page",
  page: "job",
  key: "journey",
  results: ["back"],
  assignee: driver,
} as const;
const journey: EventProcessDeclaration = {
  key: "job-journey",
  trigger: { kind: "on_event", event: "acme.fleet.job_updated" },
  subject: { recordType: "acme.fleet.Job" },
  steps: [page],
};

function check(process: ProcessDeclaration) {
  return checkManualProcesses(
    [
      {
        ...fleet({ processes: [process] }),
        pages: [
          ...fleet().pages!,
          { ...board({ type: "Button", props: { label: "Close" } }), id: "quiet" },
        ],
      },
    ],
    {},
    {
      "acme.fleet.job_updated": {
        recordType: "acme.fleet.Job",
        recordIds: () => ["job-1"],
        payloadFor: (payload: unknown) => payload,
      },
    },
  );
}

function refusal(reason: string, processKey = journey.key) {
  return new Error(`Module acme.fleet: process ${processKey} ${reason}.`);
}
