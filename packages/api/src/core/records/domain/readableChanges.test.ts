import { expect, it } from "vitest";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { EMPLOYEE } from "#test/support";

import { readableChanges } from "./readableChanges";

it("keeps changes only to records the caller may read", async () => {
  const readable = { recordType: "task" as const, recordId: "task-1", fields: ["title"] };
  const unreadable = { ...readable, recordId: "task-2" };

  const changes = await readableChanges(EMPLOYEE, registry, [readable, unreadable]);

  expect(changes).toEqual([readable]);
});

it("keeps a change to hidden fields only when it also changes a visible field", async () => {
  const hiddenOnly = { recordType: "task" as const, recordId: "task-1", fields: ["notes"] };
  const mixed = { ...hiddenOnly, fields: ["notes", "title"] };

  const changes = await readableChanges(EMPLOYEE, registry, [hiddenOnly, mixed]);

  expect(changes).toEqual([mixed]);
});

it("drops changes to unregistered record types", async () => {
  const unregistered = { recordType: "department" as const, recordId: "task-1", fields: ["name"] };

  const changes = await readableChanges(EMPLOYEE, registry, [unregistered]);

  expect(changes).toEqual([]);
});

const registry: RecordTypeRegistry = {
  task: {
    graphqlType: "Task",
    canonicalId: (id) => id,
    loadRecords: () => Promise.resolve(new Map()),
    readableIds: (_ctx, ids) => Promise.resolve(new Set(ids.filter((id) => id === "task-1"))),
    hiddenFields: () => Promise.resolve(new Map([["task-1", new Set(["notes"])]])),
  },
};
