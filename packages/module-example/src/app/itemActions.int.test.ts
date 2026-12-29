import { assert } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";
import { MAX_MARKDOWN_LENGTH } from "@getbroccoli/web-sdk/pages";

import {
  createEventBus,
  createLogger,
  employeeRecordType,
  employeesHandle,
  exampleModule,
  itemRecordType,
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

test("saves notes as a coordinator and the record port reads them back unchanged", async ({
  orm,
  seed,
}) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1" });

  await example.setNotes(itemId, NOTES);

  expect(await example.notesOf(itemId)).toBe(NOTES);
});

test("refuses a Coordinator's notes on another person's unshared item", async ({ orm, seed }) => {
  const example = await itemActions(orm, seed);
  const { id } = await seed.employee();
  const itemId = await seedItem(orm, { reference: "I-1", assigneeId: id, shared: "false" });

  await expect(example.setNotes(itemId, NOTES)).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(await itemRepository(orm).findByIds([itemId])).toMatchObject([{ notes: null }]);
});

test("saves notes without a history line or an item change event", async ({ orm, seed }) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1" });

  await example.setNotes(itemId, NOTES);

  expect(await example.history(itemId)).toEqual([]);
  expect(example.events).toEqual([]);
});

test.for(["", " \n\t "])("stores %j notes as none", async (notes, { orm, seed }) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1", notes: "Old notes" });

  await example.setNotes(itemId, notes);

  expect(await example.notesOf(itemId)).toBeNull();
});

test("refuses notes longer than the Markdown limit and keeps the old notes", async ({
  orm,
  seed,
}) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1", notes: "Old notes" });

  await expect
    .soft(example.setNotes(itemId, "a".repeat(MAX_MARKDOWN_LENGTH + 1)))
    .rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "notes", code: "too_long" }],
    });
  expect(await example.notesOf(itemId)).toBe("Old notes");
});

test("refuses an employee's notes on their own item and keeps the old notes", async ({
  orm,
  seed,
}) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, {
    reference: "Own",
    assigneeId: example.employeeId,
    notes: "Old notes",
  });

  await expect
    .soft(example.setNotes(itemId, NOTES, example.employee))
    .rejects.toMatchObject(forbidden);
  expect(await example.notesOf(itemId)).toBe("Old notes");
});

test("refuses notes from a caller with no grant and keeps the old notes", async ({ orm, seed }) => {
  const example = await itemActions(orm, seed);
  const itemId = await seedItem(orm, { reference: "I-1", notes: "Old notes" });
  const stranger = signedIn(orm, { employeeId: null, grants: [] });

  await expect.soft(example.setNotes(itemId, NOTES, stranger)).rejects.toMatchObject(forbidden);
  expect(await example.notesOf(itemId)).toBe("Old notes");
});

test.for(["00000000-0000-4000-8000-000000000001", "not-a-uuid"])(
  "refuses notes on the unknown item %s",
  async (itemId, { orm, seed }) => {
    const example = await itemActions(orm, seed);

    await expect(example.setNotes(itemId, NOTES)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "There is no such item.",
    });
  },
);

const missingId = "00000000-0000-4000-8000-000000000001";
const cause = { kind: "PROCESS_RUN_STEP", ref: "00000000-0000-4000-8000-000000000002/4" } as const;
const forbidden = { code: "FORBIDDEN", message: "You are not allowed to do this." };
const NOTES =
  "## Goal\n\n| Left | Right |\n| :--- | ----: |\n| a    |     b |\n\n- [x] Done\n- [ ] Open\n";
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
    notesOf: async (id: string) =>
      (await itemRecordType(orm).port!.read(coordinator, [id])).get(id)?.values.notes,
    setNotes: async (itemId: string, notes: string | null, author = coordinator) => {
      const action = module.processActions?.["acme.example.setItemNotes"];
      assert.isDefined(action, "Example must register acme.example.setItemNotes");
      return transact((tx) =>
        action.run(SYSTEM, tx, {
          run,
          step: { key: "saveNotes" },
          author,
          cause,
          params: { itemId, notes },
        }),
      );
    },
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
