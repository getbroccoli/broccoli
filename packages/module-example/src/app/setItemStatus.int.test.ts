import { assert } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  createEventBus,
  createLogger,
  employeesHandle,
  expect,
  exampleModule,
  recordsHandle,
  seedItem,
  signedIn,
  SYSTEM,
  test,
  transactor,
  type TestSeed,
} from "#test/support";
import { itemRepository } from "../db";

test("the assignee sets the item status with their history attribution and a committed status event", async ({
  orm,
  seed,
}) => {
  const example = await itemStatusAction(orm, seed);
  const itemId = await seedItem(orm, {
    reference: "I-1",
    assigneeId: example.assigneeId,
    status: "active",
  });
  await example.setStatus(itemId, "done");
  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ status: "done" }]);
  expect(await example.history(itemId)).toMatchObject([
    {
      node: {
        operation: "UPDATED",
        author: { kind: "SIGNED_IN_USER", id: example.author.user!.userId },
        cause,
        changes: [{ field: "status", oldValue: "active", newValue: "done" }],
      },
    },
  ]);
  expect(example.events).toEqual([
    {
      payload: { itemId, fields: ["status"], oldStatus: "active", newStatus: "done" },
      status: "done",
    },
  ]);
});

test("a coordinator can set the status of another assignee's item", async ({ orm, seed }) => {
  const example = await itemStatusAction(orm, seed);
  const coordinator = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: example.coordinatorGrants,
  });
  const itemId = await seedItem(orm, { reference: "I-1", assigneeId: example.assigneeId });

  await example.setStatus(itemId, "active", coordinator);

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ status: "active" }]);
});

test("an employee cannot set the status of an item they cannot read", async ({ orm, seed }) => {
  const example = await itemStatusAction(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1", assigneeId: (await seed.employee()).id });
  await expect(example.setStatus(itemId, "done")).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such item.",
  });
  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ status: "planned" }]);
  expect(await example.history(itemId)).toEqual([]);
  expect(example.events).toEqual([]);
});

test("a Coordinator cannot set the status of another assignee's unshared item", async ({
  orm,
  seed,
}) => {
  const example = await itemStatusAction(orm, seed);
  const coordinator = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: example.coordinatorGrants,
  });
  const itemId = await seedItem(orm, {
    reference: "I-1",
    assigneeId: example.assigneeId,
    shared: "false",
  });

  await expect(example.setStatus(itemId, "active", coordinator)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ status: "planned" }]);
});

test("setting the same status leaves history and events empty", async ({ orm, seed }) => {
  const example = await itemStatusAction(orm, seed);
  const itemId = await seedItem(orm, {
    reference: "I-1",
    assigneeId: example.assigneeId,
    status: "planned",
  });
  await example.setStatus(itemId, "planned");
  expect(await example.history(itemId)).toEqual([]);
  expect(example.events).toEqual([]);
});

test("a connected agent sets the status, attributed to its person, above the person's own change", async ({
  orm,
  seed,
}) => {
  const example = await itemStatusAction(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1", assigneeId: example.assigneeId });
  const agent = signedIn(orm, {
    employeeId: example.assigneeId,
    grants: example.grants,
    agentConnection: { id: "connection", scopes: ["broccoli:write"] },
  });
  await example.setStatus(itemId, "active");
  await example.setStatus(itemId, "done", agent);
  const id = example.author.user!.userId;
  expect(await example.history(itemId)).toMatchObject([
    {
      node: {
        author: { kind: "CONNECTED_AGENT", id },
        changes: [{ field: "status", newValue: "done" }],
      },
    },
    {
      node: {
        author: { kind: "SIGNED_IN_USER", id },
        changes: [{ field: "status", newValue: "active" }],
      },
    },
  ]);
});

const cause = { kind: "PROCESS_RUN_STEP", ref: "00000000-0000-4000-8000-000000000002/2" } as const;
async function itemStatusAction(orm: Orm, seed: TestSeed) {
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const assigneeId = (await seed.employee()).id;
  const grants = module.permissions.grants!.EMPLOYEE!;
  const author = signedIn(orm, { employeeId: assigneeId, grants });
  const events: unknown[] = [];
  const bus = createEventBus(createLogger("silent"));
  bus.subscribe({
    "acme.example.item_updated": async (payload) => {
      const [item] = await itemRepository(orm).findByIds([payload.itemId]);
      events.push({ payload, status: item?.status });
    },
  });
  const transact = transactor(orm, bus);
  const records = recordsHandle(orm, module.recordTypes);
  return {
    assigneeId,
    grants,
    author,
    coordinatorGrants: module.permissions.profiles!.find(
      ({ key }) => key === "acme.example.COORDINATOR",
    )!.grants,
    events,
    history: async (itemId: string) =>
      (await records.readHistory(SYSTEM, "acme.example.Item", itemId, {})).edges,
    setStatus: async (itemId: string, status: "planned" | "active" | "done", caller = author) => {
      const action = module.processActions?.["acme.example.setItemStatus"];
      assert.isDefined(action, "Example must register acme.example.setItemStatus");
      const run = {
        id: cause.ref.split("/")[0]!,
        recordType: "acme.example.Item",
        recordId: itemId,
        subjectEmployeeId: assigneeId,
        triggerEvent: null,
      };
      return transact((tx) =>
        action.run(SYSTEM, tx, {
          run,
          step: { key: "finish" },
          author: caller,
          cause,
          params: action.params.parse({ itemId, status }),
        }),
      );
    },
  };
}
