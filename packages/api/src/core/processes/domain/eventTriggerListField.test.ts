import { expect, it } from "vitest";
import type { EventProcessDeclaration } from "@getbroccoli/sdk/processes";
import { fleet, jobStep } from "#test/support";
import { checkManualProcesses } from "./index";
import { matchDeclaredEventStarts, matchEventStarts, type TriggeringEvents } from "./eventTrigger";

it.each([
  { filter: { in: ["driver"] }, fields: ["status", "driver"], matches: true },
  { filter: { in: ["driver"] }, fields: ["status"], matches: false },
  { filter: { notIn: ["driver"] }, fields: ["status", "driver"], matches: false },
  { filter: { notIn: ["driver"] }, fields: ["status"], matches: true },
  { filter: { in: ["driver"] }, fields: "driver", matches: true },
])("declared process compares $fields against $filter: $matches", ({ filter, fields, matches }) => {
  const { processes, event, start } = journeyEvent(filter, fields);
  expect(matchDeclaredEventStarts(processes, [event], triggeringEvents)).toEqual(
    matches ? [start] : [],
  );
});

it.each([
  { filter: { in: ["driver"] }, fields: ["status", "driver"], matches: false },
  { filter: { notIn: ["driver"] }, fields: ["status", "driver"], matches: true },
  { filter: { in: ["driver"] }, fields: "driver", matches: true },
])(
  "stored process compares $fields as one value against $filter: $matches",
  ({ filter, fields, matches }) => {
    const { processes, event, start } = journeyEvent(filter, fields);
    expect(matchEventStarts(processes, [event], triggeringEvents)).toEqual(matches ? [start] : []);
  },
);

it.each([
  { filter: { field: "fields", in: ["driver"], notIn: ["status"] }, why: "both in and notIn" },
  { filter: { field: "fields" }, why: "neither in nor notIn" },
  { filter: { field: "fields", in: null }, why: "in that is not a list of strings or nulls" },
  { filter: { field: "fields", notIn: [1] }, why: "notIn that is not a list of strings or nulls" },
])("refuses an event filter with $why", ({ filter, why }) => {
  // Module declarations can come from JavaScript without TypeScript's shape checks.
  const when = filter as NonNullable<EventProcessDeclaration["trigger"]["when"]>;
  const process: EventProcessDeclaration = {
    key: "journey",
    trigger: { kind: "on_event", event: "example.happened", when },
    subject: { recordType: "acme.fleet.Job" },
    steps: [{ ...jobStep, after: [], assignee: { kind: "subject" } }],
  };
  const events = {
    "example.happened": { ...triggeringEvents["example.happened"]!, recordType: "acme.fleet.Job" },
  };
  expect(() => checkManualProcesses([fleet({ processes: [process] })], {}, events)).toThrow(
    new Error(`Module acme.fleet: process journey filters field fields with ${why}; give one.`),
  );
});

const triggeringEvents: TriggeringEvents = {
  "example.happened": {
    recordType: "example",
    recordIds: () => ["job-1"],
    payloadFor: (payload) => payload,
  },
};

function journeyEvent(filter: { in: string[] } | { notIn: string[] }, fields: string | string[]) {
  const trigger = {
    kind: "on_event",
    run: "in_same_transaction",
    faultMode: "rollback_transaction",
    event: "example.happened",
    when: { field: "fields", ...filter },
  } as const;
  const event = { id: "event-1", type: trigger.event, payload: { fields } };
  const processes = [{ processId: "journey", trigger }];
  const start = { processId: "journey", event, recordType: "example", recordId: "job-1" };
  return { processes, event, start };
}
