import { expect, it } from "vitest";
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
