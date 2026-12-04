import { expect, it } from "vitest";
import type {
  EventProcessDeclaration,
  PageStepDeclaration,
  ProcessDeclaration,
} from "@broccoli/sdk/processes";

import { boardStep, dispatch, fleet, jobStep } from "#test/support";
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
    [fleet({ processes: [process] })],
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

function refusal(reason: string) {
  return new Error(`Module acme.fleet: process job-journey ${reason}.`);
}
