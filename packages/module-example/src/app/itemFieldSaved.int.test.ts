import type { Orm } from "@getbroccoli/sdk/db";
import type { Grant } from "@getbroccoli/sdk/security";

import {
  createEventBus,
  createLogger,
  employeeRecordType,
  employeesHandle,
  exampleModule,
  expect,
  recordsHandle,
  seedAsset,
  seedItem,
  signedIn,
  SYSTEM,
  test,
  transactor,
  type TestSeed,
} from "#test/support";
import { itemRepository } from "../db";

test("saves an item's assignee generically and publishes the item change", async ({
  orm,
  seed,
}) => {
  const { records, asCoordinator, transact, events } = await itemRecords(orm, seed);
  const coordinator = asCoordinator([
    {
      key: "item.update.all",
      object: "acme.example.item",
      actions: ["update"],
      scope: "all",
      fields: "*",
    },
    { key: "employee.read.all", object: "employee", actions: ["read"], scope: "all" },
  ]);
  const oldAssignee = await seed.employee({ firstName: "Jo", lastName: "Cole" });
  const newAssignee = await seed.employee({ firstName: "Sam", lastName: "Hart" });
  const itemId = await seedItem(orm, { reference: "I-1", assigneeId: oldAssignee.id });

  await transact((tx) =>
    records.saveField(coordinator, tx, {
      recordType: "acme.example.Item",
      recordId: itemId,
      field: "assignee",
      value: newAssignee.id,
    }),
  );

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([
    { assigneeId: newAssignee.id },
  ]);
  const history = await records.readHistory(SYSTEM, "acme.example.Item", itemId, {});
  expect(history.edges).toMatchObject([
    {
      node: {
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        changes: [
          {
            field: "assignee",
            oldValue: oldAssignee.id,
            oldLabel: "Jo Cole",
            newValue: newAssignee.id,
            newLabel: "Sam Hart",
          },
        ],
      },
    },
  ]);
  expect(events).toEqual([{ itemId, fields: ["assignee"] }]);
});

test("lets the shipped coordinator set and clear an item's asset through field saves", async ({
  orm,
  seed,
}) => {
  const { records, asCoordinator, transact } = await itemRecords(orm, seed);
  const coordinator = asCoordinator();
  const assetId = await seedAsset(orm, { name: "North yard" });
  const itemId = await seedItem(orm, { reference: "I-2" });

  await transact((tx) =>
    records.saveField(coordinator, tx, {
      recordType: "acme.example.Item",
      recordId: itemId,
      field: "asset",
      value: assetId,
    }),
  );

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ assetId }]);

  await transact((tx) =>
    records.saveField(coordinator, tx, {
      recordType: "acme.example.Item",
      recordId: itemId,
      field: "asset",
      value: null,
    }),
  );

  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ assetId: null }]);
  const history = await records.readHistory(SYSTEM, "acme.example.Item", itemId, {});
  expect(history.edges).toMatchObject([
    {
      node: {
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        changes: [{ field: "asset", oldValue: assetId, oldLabel: "North yard", newValue: null }],
      },
    },
    {
      node: {
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        changes: [{ field: "asset", oldValue: null, newValue: assetId, newLabel: "North yard" }],
      },
    },
  ]);
});

async function itemRecords(orm: Orm, seed: TestSeed) {
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const grants = module.permissions.profiles!.find(
    ({ key }) => key === "acme.example.COORDINATOR",
  )!.grants;
  const employeeId = (await seed.employee()).id;
  const records = recordsHandle(orm, {
    ...module.recordTypes,
    employee: employeeRecordType(orm),
  });
  const bus = createEventBus(createLogger("silent"));
  const events: unknown[] = [];
  bus.subscribe({
    "acme.example.item_updated": (payload) => {
      events.push(payload);
      return Promise.resolve();
    },
  });
  return {
    records,
    asCoordinator: (extraGrants: readonly Grant[] = []) =>
      signedIn(orm, { employeeId, grants: [...grants, ...extraGrants] }),
    transact: transactor(orm, bus),
    events,
  };
}
