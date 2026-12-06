import { assert } from "vitest";
import type { Orm } from "@broccoli/sdk/db";

import {
  createEventBus,
  createLogger,
  employeeRecordType,
  employeesHandle,
  exampleModule,
  transactor,
  expect,
  recordsHandle,
  seedItem,
  signedIn,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";
import { itemRepository } from "../db";

test("reassigns the assignee as a coordinator and publishes the change after commit", async ({
  orm,
  seed,
}) => {
  const example = await itemActions(orm, seed);
  const old = await seed.employee({ firstName: "Jo", lastName: "Cole" });
  const sam = await seed.employee({ firstName: "Sam", lastName: "Hart" });
  const itemId = await seedItem(orm, { reference: "I-1", assigneeId: old.id });
  await example.reassign(itemId, sam.id);
  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ assigneeId: sam.id }]);
  expect(await example.history(itemId)).toMatchObject([
    {
      node: {
        operation: "UPDATED",
        author: { kind: "SIGNED_IN_USER", id: example.coordinator.user!.userId },
        cause,
        changes: [
          {
            field: "assignee",
            oldValue: old.id,
            oldLabel: "Jo Cole",
            newValue: sam.id,
            newLabel: "Sam Hart",
          },
        ],
      },
    },
  ]);
  expect(example.events).toEqual([
    { type: "updated", payload: { itemId, fields: ["assignee"] }, committedAssignee: sam.id },
  ]);
});

test("refuses an employee's change to their own item", async ({ orm, seed }) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, { reference: "Own", assigneeId: example.employeeId });
  await expect(example.reassign(itemId, null, example.employee)).rejects.toMatchObject(forbidden);
  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([
    { assigneeId: example.employeeId },
  ]);
});

test("refuses an employee's change to their own item to an unknown assignee as forbidden", async ({
  orm,
  seed,
}) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, { reference: "Own", assigneeId: example.employeeId });

  await expect
    .soft(example.reassign(itemId, missingId, example.employee))
    .rejects.toMatchObject(forbidden);
  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([
    { assigneeId: example.employeeId },
  ]);
  expect(await example.history(itemId)).toEqual([]);
  expect(example.events).toEqual([]);
});

test("refuses an employee's change to an item without an assignee", async ({ orm, seed }) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, { reference: "Open" });
  await expect(
    example.reassign(itemId, example.employeeId, example.employee),
  ).rejects.toMatchObject(forbidden);
});

test("refuses an employee's change to another assignee's item", async ({ orm, seed }) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, {
    reference: "Other",
    assigneeId: (await seed.employee()).id,
  });
  await expect(
    example.reassign(itemId, example.employeeId, example.employee),
  ).rejects.toMatchObject(forbidden);
});

test("refuses an employee's change to an unknown item as forbidden", async ({ orm, seed }) => {
  const example = await itemActions(orm, seed);
  await expect
    .soft(example.reassign(missingId, null, example.employee))
    .rejects.toMatchObject(forbidden);
  expect(example.events).toEqual([]);
});

test("refuses to reassign an unknown item", async ({ orm, seed }) => {
  const example = await itemActions(orm, seed);
  await expect(example.reassign(missingId, null)).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such item.",
  });
});

test("refuses an unknown assignee", async ({ orm, seed }) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, { reference: "Open" });
  await expect(example.reassign(itemId, missingId)).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "The assignee is not a person in Broccoli.",
  });
  expect(await example.history(itemId)).toEqual([]);
  expect(example.events).toEqual([]);
});

test("refuses an empty assignee id when reassigning", async ({ orm, seed }) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, { reference: "Assigned", assigneeId: example.employeeId });

  await expect.soft(example.reassign(itemId, "")).rejects.toMatchObject(invalidAssignee);
  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([
    { assigneeId: example.employeeId },
  ]);
  expect(await example.history(itemId)).toEqual([]);
  expect(example.events).toEqual([]);
});

test("keeps history and events empty when the assignee stays the same", async ({ orm, seed }) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, { reference: "Same", assigneeId: example.employeeId });
  const before = await itemRepository(orm).findByIds([itemId]);
  await example.reassign(itemId, example.employeeId);
  expect(await itemRepository(orm).findByIds([itemId])).toEqual(before);
  expect(await example.history(itemId)).toEqual([]);
  expect(example.events).toEqual([]);
});

const missingId = "00000000-0000-4000-8000-000000000001";
const cause = { kind: "PROCESS_RUN_STEP", ref: "00000000-0000-4000-8000-000000000002/4" } as const;
const forbidden = { code: "FORBIDDEN", message: "You are not allowed to do this." };
const invalidAssignee = {
  code: "INVALID_INPUT",
  message: "The assignee is not a person in Broccoli.",
  fieldErrors: [{ field: "assigneeId", code: "not_found" }],
};

async function itemActions(orm: Orm, seed: TestSeed) {
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const employeeId = (await seed.employee()).id;
  const employee = signedIn(orm, { employeeId, grants: module.permissions.grants!.EMPLOYEE! });
  const profile = module.permissions.profiles!.find(
    ({ key }) => key === "acme.example.COORDINATOR",
  )!;
  const coordinator = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: profile.grants,
  });
  const bus = createEventBus(createLogger("silent"));
  const events: unknown[] = [];
  bus.subscribe({
    "acme.example.item_updated": async (payload) => {
      const [item] = await itemRepository(orm).findByIds([payload.itemId]);
      events.push({ type: "updated", payload, committedAssignee: item?.assigneeId });
    },
  });
  const transact = transactor(orm, bus);
  const run = {
    id: cause.ref.split("/")[0]!,
    recordType: "employee",
    recordId: employeeId,
    subjectEmployeeId: employeeId,
    triggerEvent: null,
  };
  return {
    employeeId,
    coordinator,
    employee,
    events,
    history: async (id: string) =>
      (
        await recordsHandle(orm, {
          ...module.recordTypes,
          employee: employeeRecordType(orm),
        }).readHistory(SYSTEM, "acme.example.Item", id, {})
      ).edges,
    reassign: async (itemId: string, assigneeId: string | null, author = coordinator) => {
      const action = module.processActions?.["acme.example.reassignItem"];
      assert.isDefined(action, "Example must register acme.example.reassignItem");
      return transact((tx) =>
        action.run(SYSTEM, tx, {
          run,
          step: { key: "save" },
          author,
          cause,
          params: { itemId, assigneeId },
        }),
      );
    },
  };
}
