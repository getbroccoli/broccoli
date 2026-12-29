import type { Orm } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  authoredDefinition,
  authoredProcesses,
  authoredStep,
  employeesHandle,
  exampleModule,
  expect,
  recordsHandle,
  seedItem,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

// An admin's own process on a module's status event, as an item turning active: one task, once.

test("an item turning active gives its coordinator one task, and later edits none", async ({
  orm,
  seed,
}) => {
  const example = await publishedOnActive(orm, seed);

  await example.update({ status: "active" });
  const [run, ...others] = await example.runs();
  expect(others).toEqual([]);
  expect(run!.record).toEqual({ recordType: "acme.example.Item", recordId: example.itemId });
  expect((await example.read(run!.id)).steps).toMatchObject([
    {
      title: "Item went from planned to active",
      task: { assigneeEmployeeId: example.coordinatorId },
    },
  ]);

  await example.update({ points: 5 });
  await example.update({ status: "active" });
  expect(await example.runs()).toHaveLength(1);
});

test("an item leaving the status starts nothing", async ({ orm, seed }) => {
  const example = await publishedOnActive(orm, seed);

  await example.update({ status: "done" });

  expect(await example.runs()).toEqual([]);
});

async function publishedOnActive(orm: Orm, seed: TestSeed) {
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const authored = authoredProcesses(orm, "2027-03-01", {
    recordTypes: module.recordTypes,
    triggeringEvents: module.triggeringEvents,
  });
  const coordinator = await seed.employee();
  const itemId = await seedItem(orm, { reference: "C-4", coordinatorId: coordinator.id });
  const key = await authored.publish("Item turned active", ON_ACTIVE);
  const editor = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: module.permissions.profiles!.find(({ key }) => key === "acme.example.COORDINATOR")!
      .grants,
  });
  return {
    itemId,
    coordinatorId: coordinator.id,
    read: authored.read,
    runs: () => authored.processes.listRuns(ADMIN, key),
    update: (fields: { points: number } | { status: "active" | "done" }) =>
      authored.transact((tx) =>
        module.pageActions["acme.example.updateItem"].run(editor, tx, { itemId, ...fields }),
      ),
  };
}

const ON_ACTIVE = authoredDefinition({
  subject: { recordType: "acme.example.Item" },
  trigger: {
    kind: "on_event",
    event: "acme.example.item_updated",
    when: [
      { field: "oldStatus", notIn: ["active"] },
      { field: "newStatus", in: ["active"] },
    ],
    run: "in_same_transaction",
    faultMode: "rollback_transaction",
  },
  steps: [
    authoredStep("cover", {
      assignee: { kind: "record_employee", field: "coordinator" },
      title: "Item went from {event.oldStatus} to {event.newStatus}",
    }),
  ],
});
