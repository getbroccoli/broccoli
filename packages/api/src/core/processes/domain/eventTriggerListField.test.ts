import { expect, it } from "vitest";
import { matchEventStarts } from "./eventTrigger";

it.each([
  { filter: { in: ["driver"] }, fields: ["status", "driver"], matches: true },
  { filter: { in: ["driver"] }, fields: ["status"], matches: false },
  { filter: { notIn: ["driver"] }, fields: ["status", "driver"], matches: false },
  { filter: { notIn: ["driver"] }, fields: ["status"], matches: true },
])("matches $fields against $filter: $matches", ({ filter, fields, matches }) => {
  const trigger = {
    kind: "on_event" as const,
    run: "in_same_transaction" as const,
    faultMode: "rollback_transaction" as const,
    event: "example.happened",
    when: { field: "fields", ...filter },
  };
  const event = { id: "event-1", type: trigger.event, payload: { fields } };
  const starts = matchEventStarts([{ processId: "journey", trigger }], [event], {
    "example.happened": {
      recordType: "example",
      recordIds: () => ["job-1"],
      payloadFor: (payload) => payload,
    },
  });
  expect(starts).toEqual(
    matches ? [{ processId: "journey", event, recordType: "example", recordId: "job-1" }] : [],
  );
});
