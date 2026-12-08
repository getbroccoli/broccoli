import type { Orm } from "@broccoli/sdk/db";
import type { Grant } from "@broccoli/sdk/security";

import {
  createEventBus,
  createLogger,
  employeesHandle,
  exampleModule,
  expect,
  itemRecordType,
  recordsHandle,
  seedItem,
  signedIn,
  SYSTEM,
  test,
  transactor,
} from "#test/support";

test("refuses notes from a caller who may update only the assignee and keeps the old notes", async ({
  orm,
}) => {
  const itemId = await seedItem(orm, { reference: "I-1", notes: "Old notes" });

  await expect
    .soft(saveNotes(orm, itemId, ["assignee"]))
    .rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await notesOf(orm, itemId)).toBe("Old notes");
});

test("saves notes from a caller who may update the notes", async ({ orm }) => {
  const itemId = await seedItem(orm, { reference: "I-1", notes: "Old notes" });

  await saveNotes(orm, itemId, ["notes"]);

  expect(await notesOf(orm, itemId)).toBe("New notes");
});

test("saves notes with the module's own coordinator grants", async ({ orm }) => {
  const itemId = await seedItem(orm, { reference: "I-1", notes: "Old notes" });
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const coordinator = module.permissions.profiles!.find(
    ({ key }) => key === "acme.example.COORDINATOR",
  )!;

  await saveNotesWith(orm, itemId, coordinator.grants);

  expect(await notesOf(orm, itemId)).toBe("New notes");
});

/** Saves "New notes" on the item as a caller who may read every item and update only `fields`. */
function saveNotes(orm: Orm, itemId: string, fields: readonly string[]) {
  const grant = {
    key: "acme.example.items",
    object: "acme.example.item",
    actions: ["read", "update"],
    scope: "all",
    fields,
  } as const;
  return saveNotesWith(orm, itemId, [grant]);
}

/** Saves "New notes" on the item as a caller holding `grants`. */
function saveNotesWith(orm: Orm, itemId: string, grants: readonly Grant[]) {
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const author = signedIn(orm, { employeeId: null, grants });
  const action = module.processActions["acme.example.setItemNotes"]!;
  return transactor(
    orm,
    createEventBus(createLogger("silent")),
  )((tx) =>
    action.run(SYSTEM, tx, {
      run: RUN,
      step: { key: "saveNotes" },
      author,
      cause: { kind: "PROCESS_RUN_STEP", ref: `${RUN.id}/2` },
      params: { itemId, notes: "New notes" },
    }),
  );
}

async function notesOf(orm: Orm, itemId: string) {
  return (await itemRecordType(orm).port!.read(SYSTEM, [itemId])).get(itemId)?.values.notes;
}

const RUN = {
  id: "00000000-0000-4000-8000-000000000002",
  recordType: "acme.example.Item",
  recordId: "00000000-0000-4000-8000-000000000003",
  subjectEmployeeId: null,
  triggerEvent: null,
};
