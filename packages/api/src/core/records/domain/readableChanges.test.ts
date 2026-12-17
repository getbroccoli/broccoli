import { expect, it } from "vitest";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import {
  PERMISSION_PROFILES,
  PrincipalSecurityContext,
  type RecordValue,
} from "@getbroccoli/sdk/security";

import { EMPLOYEE, emptyEmployeeDirectory, sharedExampleRegistration } from "#test/support";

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

it("keeps a change to a sensitive record only once its value turns ordinary", async () => {
  const values = new Map([
    ["shared", "true"],
    ["unshared", "false"],
  ]);
  const subjects = new Map([
    ["shared", "employee-1"],
    ["unshared", "employee-1"],
  ]);
  const shared = { recordType: "example" as const, recordId: "shared", fields: ["title"] };
  const unshared = { ...shared, recordId: "unshared" };
  const examples = { example: sharedExampleRegistration(values, subjects) };
  const before = await readableChanges(EXAMPLE_READER, examples, [shared, unshared]);

  values.set("unshared", "true");
  const after = await readableChanges(EXAMPLE_READER, examples, [shared, unshared]);

  expect(before).toEqual([shared]);
  expect(after).toEqual([shared, unshared]);
});

it("hides a deleted unshared record from a manager with a plain report grant", async () => {
  const deleted = deletedExample({ property: "shared", value: "false", sensitive: true });

  const changes = await readableChanges(REPORTS_MANAGER, deletedExamples, [deleted]);

  expect(changes).toEqual([]);
});

it("shows a deleted shared record to a manager with a plain report grant", async () => {
  const deleted = deletedExample({ property: "shared", value: "true", sensitive: false });

  const changes = await readableChanges(REPORTS_MANAGER, deletedExamples, [deleted]);

  expect(changes).toEqual([deleted]);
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

/** An employee holding only a plain read on every example record. */
const EXAMPLE_READER = PrincipalSecurityContext.user(
  {
    userId: "user-1",
    email: "reader@example.com",
    isOwner: false,
    permissionProfiles: ["custom.reader"],
    employeeId: null,
  },
  emptyEmployeeDirectory,
  {
    profiles: {
      ...PERMISSION_PROFILES,
      "custom.reader": {
        builtIn: false,
        grants: [{ key: "custom.read", object: "example", actions: ["read"], scope: "all" }],
        operations: [],
      },
    },
  },
);

const deletedExamples = { example: sharedExampleRegistration(new Map(), new Map()) };

/** A manager whose one direct report is `report-1`, holding only a plain read on their examples. */
const REPORTS_MANAGER = PrincipalSecurityContext.user(
  {
    userId: "user-2",
    email: "manager@example.com",
    isOwner: false,
    permissionProfiles: ["custom.manager"],
    employeeId: "manager-1",
  },
  {
    ...emptyEmployeeDirectory,
    reportsBelow: () => Promise.resolve([{ id: "report-1", depth: 1 }]),
  },
  {
    profiles: {
      ...PERMISSION_PROFILES,
      "custom.manager": {
        builtIn: false,
        grants: [
          { key: "custom.read", object: "example", actions: ["read"], scope: "direct_reports" },
        ],
        operations: [],
      },
    },
  },
);

/** The deletion of report-1's example `gone`, kept with the value it had. */
function deletedExample(record: RecordValue) {
  return {
    recordType: "example" as const,
    recordId: "gone",
    fields: ["title"],
    deletedRecordAccess: { subject: "report-1", record },
  };
}
