// Contract of editorItems.ts, which this test is written against:
//   export type EditorItem = {
//     kind: "object" | "operation";
//     key: string; // the object id, or the operation key
//     label: string;
//     summary: string;
//     hasAccess: boolean;
//   };
//   export type EditorGroup = { module: string | null; label: string; items: EditorItem[] }; // null is Workspace
//   export function groupsOf(
//     objects: readonly { object: string }[],
//     operations: readonly { key: string; module: string | null; label: string | null }[],
//     draft: { ticks: Record<string, Ticks>; operations: readonly string[]; extraGrants?: readonly ProfileGrant[] },
//     hideNoAccess: boolean,
//   ): EditorGroup[];
import { expect, it } from "vitest";

import { type EditorGroup, groupsOf } from "./editorItems";
import type { ProfileGrant, Ticks } from "./profileGrid";

it("groups the items as Workspace, People and Time off, in that order", () => {
  const groups = groupsOf(OBJECTS, OPERATIONS, NOTHING_TICKED, false);

  expect(groups.map((group) => group.label)).toEqual(["Workspace", "People", "Time off"]);
});

it("lists a group's objects before its operations", () => {
  const groups = groupsOf(OBJECTS, OPERATIONS, NOTHING_TICKED, false);

  expect(keysOf(groups)).toEqual([
    ["process_run", "MANAGE_WORKSPACE", "MANAGE_PERMISSIONS"],
    ["employee", "terms", "employees.MANAGE_TERMS"],
    ["time_off", "working_pattern", "timeOff.MANAGE_SETTINGS"],
  ]);
});

it("labels an object by its object label and an operation by its catalog label", () => {
  const items = groupsOf(OBJECTS, OPERATIONS, NOTHING_TICKED, false).flatMap(
    (group) => group.items,
  );

  expect(items.find((item) => item.key === "employee")?.label).toBe("People");
  expect(items.find((item) => item.key === "timeOff.MANAGE_SETTINGS")?.label).toBe(
    "Time off settings",
  );
});

it("sums up an object with Everyone View and two other ticked rows as Everyone +2", () => {
  const ticks: Record<string, Ticks> = {
    employee: { self: ["read", "update"], direct_reports: ["update"], all: ["read"] },
  };

  const item = itemOf(groupsOf(OBJECTS, OPERATIONS, { ticks, operations: [] }, false), "employee");

  expect(item?.summary).toBe("Everyone +2");
  expect(item?.hasAccess).toBe(true);
});

it("sums up an object without a tick as No access", () => {
  const item = itemOf(groupsOf(OBJECTS, OPERATIONS, NOTHING_TICKED, false), "employee");

  expect(item?.summary).toBe("No access");
  expect(item?.hasAccess).toBe(false);
});

it("sums up an operation the draft allows as Allowed", () => {
  const draft = { ticks: {}, operations: ["MANAGE_PERMISSIONS"] };

  const item = itemOf(groupsOf(OBJECTS, OPERATIONS, draft, false), "MANAGE_PERMISSIONS");

  expect(item?.summary).toBe("Allowed");
  expect(item?.hasAccess).toBe(true);
});

it("hides the items without access and the groups left empty when Hide no access is on", () => {
  const ticks: Record<string, Ticks> = { employee: { all: ["read"] } };

  const groups = groupsOf(OBJECTS, OPERATIONS, { ticks, operations: ["MANAGE_PERMISSIONS"] }, true);

  expect(keysOf(groups)).toEqual([["MANAGE_PERMISSIONS"], ["employee"]]);
});

it("puts an object of no known module under Workspace", () => {
  const objects = [{ object: "employee" }, { object: "acme_example_item" }];

  const groups = groupsOf(objects, [], NOTHING_TICKED, false);

  expect(groups.map((group) => [group.label, group.items.map((item) => item.key)])).toEqual([
    ["Workspace", ["acme_example_item"]],
    ["People", ["employee"]],
  ]);
});

it("puts a module's object and its operations in one group named after the module", () => {
  const operation = { key: "acme.fleet.MANAGE_SETTINGS", module: "acme.fleet", label: "Settings" };

  const groups = groupsOf([{ object: "acme.fleet.job" }], [operation], NOTHING_TICKED, false);

  expect(groups.map((group) => [group.label, group.items.map((item) => item.label)])).toEqual([
    ["Fleet", ["Job", "Settings"]],
  ]);
});

it("names the document object and its group Documents", () => {
  const groups = groupsOf([{ object: "document" }], [], NOTHING_TICKED, false);

  expect(groups.map((group) => group.label)).toEqual(["Documents"]);
  expect(itemOf(groups, "document")?.label).toBe("Documents");
});

it("gives a restricted document grant All reports access and keeps its group", () => {
  const extraGrants: readonly ProfileGrant[] = [
    {
      object: "document",
      actions: ["read"],
      scope: "all_reports",
      onlyRecords: { category: ["certificates"] },
    },
  ];
  const draft = { ticks: {}, operations: [], extraGrants };

  const groups = groupsOf([{ object: "document" }], [], draft, true);
  const item = itemOf(groups, "document");

  expect(groups.map((group) => group.label)).toEqual(["Documents"]);
  expect(item?.summary).toBe("All reports");
  expect(item?.hasAccess).toBe(true);
});

it("gives a time_off create grant at self Self access", () => {
  const extraGrants: readonly ProfileGrant[] = [
    { object: "time_off", actions: ["create"], scope: "self" },
  ];
  const draft = { ticks: {}, operations: [], extraGrants };

  const groups = groupsOf([{ object: "time_off" }], [], draft, false);
  const item = itemOf(groups, "time_off");

  expect(item?.summary).toBe("Self");
  expect(item?.hasAccess).toBe(true);
});

function keysOf(groups: readonly EditorGroup[]): string[][] {
  return groups.map((group) => group.items.map((item) => item.key));
}

function itemOf(groups: readonly EditorGroup[], key: string) {
  return groups.flatMap((group) => group.items).find((item) => item.key === key);
}

const NOTHING_TICKED = { ticks: {}, operations: [] };

const OBJECTS = [
  { object: "employee" },
  { object: "terms" },
  { object: "time_off" },
  { object: "working_pattern" },
  { object: "process_run" },
];

const OPERATIONS = [
  { key: "MANAGE_WORKSPACE", module: null, label: null },
  { key: "MANAGE_PERMISSIONS", module: null, label: null },
  { key: "employees.MANAGE_TERMS", module: "employees", label: "Terms and working weeks" },
  // eslint-disable-next-line broccoli-modules/module-id -- the test names a module id to group its operation.
  { key: "timeOff.MANAGE_SETTINGS", module: "timeOff", label: "Time off settings" },
];
