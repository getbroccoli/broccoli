import { type Orm, sql } from "@getbroccoli/sdk/db";

import {
  createRecordHistoryReaderService,
  expect,
  ITEM_TYPE,
  PDF,
  privateItems,
  recordAttachmentService,
  recordsHandle,
  SYSTEM,
  test,
  testTransactor,
} from "#test/support";

test("hides an unshared item's attachments from the manager", async ({ orm, seed }) => {
  const { registry, assignee, manager, unshared } = await privateItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  const added = await service.add(assignee, fileOn(unshared));

  await expect(service.list(manager, ITEM_TYPE, unshared, {})).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(await service.readDownload(manager, added.id)).toBeNull();
  const byRecord = await recordsHandle(orm, registry).listAttachments(manager, ITEM_TYPE, [
    unshared,
  ]);
  expect([...byRecord.keys()]).toEqual([]);
});

test("shows the manager an item's attachments once it is shared", async ({ orm, seed }) => {
  const { registry, assignee, manager, unshared, setShared } = await privateItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  const added = await service.add(assignee, fileOn(unshared));

  await setShared(unshared, "true");

  const list = await service.list(manager, ITEM_TYPE, unshared, {});
  expect(list.edges.map(({ node }) => node.id)).toEqual([added.id]);
  expect(await service.readDownload(manager, added.id)).toMatchObject({ content: PDF });
});

test("an assignee holding Item owner deletes a file from their unshared item", async ({
  orm,
  seed,
}) => {
  const { registry, assignee, unshared } = await privateItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  const added = await service.add(assignee, fileOn(unshared));

  await service.delete(assignee, added.id);

  expect((await service.list(assignee, ITEM_TYPE, unshared, {})).edges).toEqual([]);
});

test("a plain update grant on every item cannot add a file to an unshared item", async ({
  orm,
  seed,
}) => {
  const { editor, registry, unshared } = await privateItems(orm, seed);
  const service = recordAttachmentService(orm, registry);

  await expect(service.add(editor, fileOn(unshared))).rejects.toMatchObject({
    name: "ApplicationError",
  });

  expect((await service.list(SYSTEM, ITEM_TYPE, unshared, {})).edges).toEqual([]);
});

test("hides an unshared item's labels from the manager until it is shared", async ({
  orm,
  seed,
}) => {
  const { registry, manager, unshared, setShared } = await privateItems(orm, seed);
  const records = recordsHandle(orm, registry);
  await attachLabel(orm, unshared, await seedLabel(orm, "Urgent"));

  const before = await records.listLabels(manager, ITEM_TYPE, [unshared]);
  await setShared(unshared, "true");
  const after = await records.listLabels(manager, ITEM_TYPE, [unshared]);

  expect(before.has(unshared)).toBe(false);
  expect(after.get(unshared)?.map(({ name }) => name)).toEqual(["Urgent"]);
});

test("an assignee holding Item owner labels their unshared item", async ({ orm, seed }) => {
  const { registry, assignee, unshared } = await privateItems(orm, seed);
  const labelId = await seedLabel(orm, "Urgent");

  const labels = await recordsHandle(orm, registry).setLabels(assignee, ITEM_TYPE, unshared, [
    labelId,
  ]);

  expect(labels.map(({ id }) => id)).toEqual([labelId]);
});

test("a plain update grant on every item cannot label an unshared item", async ({ orm, seed }) => {
  const { editor, registry, unshared } = await privateItems(orm, seed);
  const labelId = await seedLabel(orm, "Urgent");

  await expect(
    recordsHandle(orm, registry).setLabels(editor, ITEM_TYPE, unshared, [labelId]),
  ).rejects.toMatchObject({ name: "ApplicationError" });
});

test("refuses the manager an unshared item's history until it is shared", async ({ orm, seed }) => {
  const { registry, manager, unshared, setShared } = await privateItems(orm, seed);
  const records = recordsHandle(orm, registry);
  await appendNotesChange(orm, unshared);

  await expect(records.readHistory(manager, ITEM_TYPE, unshared, {})).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot read this history.",
  });
  await setShared(unshared, "true");

  expect((await records.readHistory(manager, ITEM_TYPE, unshared, {})).edges).toHaveLength(1);
});

test("leaves an unshared item out of the manager's histories", async ({ orm, seed }) => {
  const { registry, manager, unshared, shared } = await privateItems(orm, seed);
  await appendNotesChange(orm, unshared);
  await appendNotesChange(orm, shared);
  const reader = createRecordHistoryReaderService(orm, registry);

  const pages = await reader.readHistories(manager, ITEM_TYPE, [unshared, shared], { first: 5 });

  expect([...pages.keys()]).toEqual([shared]);
});

const fileOn = (recordId: string) =>
  ({ recordType: ITEM_TYPE, recordId, name: "plan.pdf", bytes: PDF }) as const;

async function seedLabel(orm: Orm, name: string) {
  const { rows } = await orm.execute<{ id: string }>(sql`
    insert into labels (name, colour) values (${name}, 'grey') returning id
  `);
  return rows[0]!.id;
}

async function attachLabel(orm: Orm, itemId: string, labelId: string) {
  await orm.execute(sql`
    insert into record_labels (record_type, record_id, label_id)
    values (${ITEM_TYPE}, ${itemId}, ${labelId})
  `);
}

const appendNotesChange = (orm: Orm, recordId: string) =>
  testTransactor(orm)((tx) =>
    recordsHandle(orm)
      .trusted(tx)
      .appendHistory(SYSTEM, {
        recordType: ITEM_TYPE,
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [{ recordId, changes: [{ field: "notes", oldValue: null, newValue: "Hi" }] }],
      }),
  );
