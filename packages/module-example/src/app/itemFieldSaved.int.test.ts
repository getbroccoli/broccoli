import type { Orm } from "@getbroccoli/sdk/db";

import {
  createEventBus,
  createLogger,
  employeeRecordType,
  employeesHandle,
  exampleModule,
  expect,
  recordsHandle,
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
  const { records, coordinator, transact, events } = await itemRecords(orm, seed);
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

async function itemRecords(orm: Orm, seed: TestSeed) {
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const coordinator = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: [
      ...module.permissions.profiles!.find(({ key }) => key === "acme.example.COORDINATOR")!.grants,
      {
        key: "item.update.all",
        object: "acme.example.item",
        actions: ["update"],
        scope: "all",
        fields: "*",
      },
      { key: "employee.read.all", object: "employee", actions: ["read"], scope: "all" },
    ],
  });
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
  return { records, coordinator, transact: transactor(orm, bus), events };
}
