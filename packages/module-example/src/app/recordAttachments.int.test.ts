import { eq, sql } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  actingAs,
  attachmentItems,
  expect,
  ITEM_TYPE,
  OWNER,
  PDF,
  recordAttachmentService,
  recordHistory,
  recordsHandle,
  storedFileIds,
  SYSTEM,
  test,
} from "#test/support";
import { exampleItems, itemRepository } from "../db";

test("adding a PDF records its name and the coordinator who added it", async ({ orm, seed }) => {
  const { registry, coordinator, item, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);

  const added = await service.add(coordinator, input);

  expect(added).toMatchObject({
    name: "plan.pdf",
    sizeBytes: PDF.length,
    mimeType: "application/pdf",
    url: `/api/record-attachments/${added.id}`,
  });
  const history = await recordHistory.read(orm, ITEM_TYPE, item, {});
  expect(history.edges.map(({ node }) => node)).toMatchObject([
    {
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      author: { kind: "SIGNED_IN_USER", id: coordinator.user!.userId },
      changes: [{ field: "attachments", oldValue: null, newValue: "plan.pdf" }],
    },
  ]);
});

test("finishing an approved browser upload after the owner closes a draft leaves only the status change", async ({
  orm,
  seed,
  transact,
}) => {
  const { registry, input } = await attachmentItems(orm, seed);
  const item = registry[ITEM_TYPE];
  const types = {
    [ITEM_TYPE]: {
      graphqlType: item.graphqlType,
      canonicalId: (id) => item.canonicalId(id),
      loadRecords: (ids) => item.loadRecords(ids),
      attachments: true,
      port: {
        ...item.port!,
        object: "acme.example.item",
        storage: {
          table: exampleItems,
          id: exampleItems.id,
          columns: { status: exampleItems.status },
        },
      },
      readableIds: async (_ctx, ids) => new Set((await item.loadRecords(ids)).keys()),
      editableIds: async (ctx, ids) => {
        const rows = await itemRepository(orm).findByIds(ids);
        return new Set(
          rows.filter((row) => ctx.user?.isOwner && row.status === "planned").map((row) => row.id),
        );
      },
      editableFields: ["status"],
    },
  } satisfies RecordTypeRegistry;
  const records = recordsHandle(orm, types);
  const service = recordAttachmentService(orm, types);
  const { recordType, recordId } = input;
  await service.authorizeAdd(OWNER, recordType, recordId);

  await transact((tx) =>
    records.saveField(OWNER, tx, { recordType, recordId, field: "status", value: "done" }),
  );
  await expect(service.add(OWNER, input)).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect(await storedFileIds(orm)).toEqual([]);
  const history = await recordHistory.read(orm, recordType, recordId, {});
  expect(history.edges.flatMap(({ node }) => node.changes.map(({ field }) => field))).toEqual([
    "status",
  ]);
});

test("an assignee lists and downloads their item's attachment", async ({ orm, seed }) => {
  const { registry, coordinator, sam, item, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  const added = await service.add(coordinator, input);

  const list = await service.list(sam, ITEM_TYPE, item, {});
  expect(list.edges.map(({ node }) => node.id)).toEqual([added.id]);
  expect(await service.readDownload(sam, added.id)).toMatchObject({
    name: "plan.pdf",
    content: PDF,
    mimeType: "application/pdf",
  });
});

test("a read-only assignee cannot add a file or a history line", async ({ orm, seed }) => {
  const { registry, sam, item, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);

  await expect(service.add(sam, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await storedFileIds(orm)).toEqual([]);
  expect((await service.list(sam, ITEM_TYPE, item, {})).edges).toEqual([]);
  expect((await recordHistory.read(orm, ITEM_TYPE, item, {})).edges).toEqual([]);
});

test("acting as the assignee gives the actor only the assignee's attachment rights", async ({
  orm,
  seed,
}) => {
  const { registry, sam, employeeGrants, input } = await attachmentItems(orm, seed);
  const ctx = actingAs(orm, {
    actor: await seed.owner(),
    employeeId: sam.user!.employeeId!,
    definitions: {
      ...PERMISSION_PROFILES,
      EMPLOYEE: { ...PERMISSION_PROFILES.EMPLOYEE, grants: employeeGrants },
    },
  });
  const service = recordAttachmentService(orm, registry);

  await expect(service.add(ctx, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await storedFileIds(orm)).toEqual([]);
});

test("a read-only assignee cannot delete a file or append a deletion line", async ({
  orm,
  seed,
}) => {
  const { registry, coordinator, sam, item, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  const added = await service.add(coordinator, input);

  await expect(service.delete(sam, added.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await service.readDownload(sam, added.id)).toMatchObject({ content: PDF });
  expect((await recordHistory.read(orm, ITEM_TYPE, item, {})).edges).toHaveLength(1);
});

test("an employee cannot discover another assignee's attachments", async ({ orm, seed }) => {
  const { registry, coordinator, ben, item, otherItem, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  const added = await service.add(coordinator, input);
  const records = recordsHandle(orm, registry);

  await expect(service.list(ben, ITEM_TYPE, item, {})).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await service.readDownload(ben, added.id)).toBeNull();
  await expect(service.delete(ben, added.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  const own = await service.add(coordinator, { ...input, recordId: otherItem });
  const byRecord = await records.listAttachments(ben, ITEM_TYPE, [item, otherItem]);
  expect([...byRecord.keys()]).toEqual([otherItem]);
  expect(byRecord.get(otherItem)?.map(({ id }) => id)).toEqual([own.id]);
});

test("deleting an attachment removes its bytes and keeps the name in history", async ({
  orm,
  seed,
}) => {
  const { registry, coordinator, item, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  const added = await service.add(coordinator, input);

  await service.delete(coordinator, added.id);

  expect((await service.list(coordinator, ITEM_TYPE, item, {})).edges).toEqual([]);
  expect(await storedFileIds(orm)).toEqual([]);
  const history = await recordHistory.read(orm, ITEM_TYPE, item, {});
  expect(history.edges).toHaveLength(2);
  expect(history.edges[0]?.node).toMatchObject({
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    author: { kind: "SIGNED_IN_USER", id: coordinator.user!.userId },
    changes: [{ field: "attachments", oldValue: "plan.pdf", newValue: null }],
  });
  await expect(service.delete(coordinator, added.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("a trusted add refuses a file over 10 MB without storing it", async ({
  orm,
  seed,
  transact,
}) => {
  const { registry, coordinator, item, input } = await attachmentItems(orm, seed);
  const records = recordsHandle(orm, registry);
  const bytes = Buffer.alloc(10 * 1024 * 1024 + 1);
  PDF.copy(bytes);

  await expect(
    transact((tx) => records.trusted(tx).addAttachment(SYSTEM, { ...input, bytes })),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "file", code: "too_large" }],
  });
  expect(await storedFileIds(orm)).toEqual([]);
  expect((await records.listAttachments(coordinator, ITEM_TYPE, [item])).get(item) ?? []).toEqual(
    [],
  );
});

test("a trusted reset accepts an upper-case record id and deletes its attachments and bytes", async ({
  orm,
  seed,
  transact,
}) => {
  const { registry, coordinator, item, input } = await attachmentItems(orm, seed);
  const records = recordsHandle(orm, registry);
  const service = recordAttachmentService(orm, registry);
  await service.add(coordinator, input);

  await transact((tx) => records.trusted(tx).deleteAttachments(ITEM_TYPE, [item.toUpperCase()]));

  expect((await service.list(coordinator, ITEM_TYPE, item, {})).edges).toEqual([]);
  expect(await storedFileIds(orm)).toEqual([]);
});

test("a trusted reset deletes attachments and stored bytes after the record type turns attachments off", async ({
  orm,
  seed,
  transact,
}) => {
  const { registry, coordinator, item, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  await service.add(coordinator, input);
  const disabled = { ...registry, [ITEM_TYPE]: { ...registry[ITEM_TYPE], attachments: false } };
  const records = recordsHandle(orm, disabled);

  await transact((tx) => records.trusted(tx).deleteAttachments(ITEM_TYPE, [item.toUpperCase()]));

  expect.soft((await service.list(coordinator, ITEM_TYPE, item, {})).edges).toHaveLength(0);
  expect(await storedFileIds(orm)).toHaveLength(0);
});

test("the trusted reset deletes just the selected records' attachments without writing history", async ({
  orm,
  seed,
  transact,
}) => {
  const { registry, coordinator, item, otherItem, input } = await attachmentItems(orm, seed);
  const records = recordsHandle(orm, registry);
  const service = recordAttachmentService(orm, registry);
  await transact((tx) => records.trusted(tx).addAttachment(SYSTEM, input));
  const other = await service.add(coordinator, { ...input, recordId: otherItem });
  const before = await recordHistory.read(orm, ITEM_TYPE, item, {});

  await transact((tx) => records.trusted(tx).deleteAttachments(ITEM_TYPE, [item]));

  expect((await service.list(coordinator, ITEM_TYPE, item, {})).edges).toEqual([]);
  expect(await storedFileIds(orm)).toHaveLength(1);
  expect(await service.readDownload(coordinator, other.id)).toMatchObject({ content: PDF });
  expect(await recordHistory.read(orm, ITEM_TYPE, item, {})).toEqual(before);
  expect(before.edges.map(({ node }) => node.author)).toEqual([
    { kind: "BROCCOLI_ITSELF", id: null },
  ]);
});

test("turning attachments off hides existing rows and refuses new files", async ({
  orm,
  seed,
  transact,
}) => {
  const { registry, coordinator, item, input } = await attachmentItems(orm, seed);
  const added = await recordAttachmentService(orm, registry).add(coordinator, input);
  const disabled = { ...registry, [ITEM_TYPE]: { ...registry[ITEM_TYPE], attachments: false } };
  const service = recordAttachmentService(orm, disabled);

  await expect(service.list(coordinator, ITEM_TYPE, item, {})).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(service.add(coordinator, input)).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(await service.readDownload(coordinator, added.id)).toBeNull();
  await expect(service.delete(coordinator, added.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  const records = recordsHandle(orm, disabled);
  expect((await records.listAttachments(coordinator, ITEM_TYPE, [item])).size).toBe(0);
  await expect(
    transact((tx) => records.trusted(tx).addAttachment(SYSTEM, input)),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("unknown records and malformed attachment ids reveal nothing", async ({ orm, seed }) => {
  const { registry, coordinator, sam, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  const recordId = "00000000-0000-4000-8000-000000000001";

  await expect(service.list(sam, ITEM_TYPE, recordId, {})).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(service.add(coordinator, { ...input, recordId })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await service.readDownload(coordinator, "unknown")).toBeNull();
  await expect(service.delete(coordinator, "unknown")).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("a file whose content disagrees with its extension leaves no bytes, attachment or history", async ({
  orm,
  seed,
}) => {
  const { registry, coordinator, item, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);

  await expect(
    service.add(coordinator, { ...input, bytes: Buffer.from("plain text") }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "file", code: "file_content_mismatch" }],
  });
  expect(await storedFileIds(orm)).toEqual([]);
  expect((await service.list(coordinator, ITEM_TYPE, item, {})).edges).toEqual([]);
  expect((await recordHistory.read(orm, ITEM_TYPE, item, {})).edges).toEqual([]);
});

test("a failed history append rolls back the attachment row and its bytes", async ({
  orm,
  seed,
}) => {
  const { registry, coordinator, item, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  await orm.execute(
    sql`alter table record_history add constraint refuse_update check (operation <> 'updated')`,
  );

  await expect(service.add(coordinator, input)).rejects.toMatchObject({
    cause: { code: "23514", constraint: "refuse_update" },
  });
  expect(await storedFileIds(orm)).toEqual([]);
  expect((await service.list(coordinator, ITEM_TYPE, item, {})).edges).toEqual([]);
});

test("the clean-up deletes the files of a record that is gone and keeps the others", async ({
  orm,
  seed,
}) => {
  const { registry, coordinator, item, otherItem, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  await service.add(coordinator, input);
  const kept = await service.add(coordinator, { ...input, recordId: otherItem });
  await orm.delete(exampleItems).where(eq(exampleItems.id, item));

  await service.deleteLeftovers();

  expect(await storedFileIds(orm)).toHaveLength(1);
  expect((await service.list(coordinator, ITEM_TYPE, otherItem, {})).edges).toMatchObject([
    { node: { id: kept.id } },
  ]);
});

test("the clean-up keeps the files of a type whose module is off", async ({ orm, seed }) => {
  const { registry, coordinator, item, input } = await attachmentItems(orm, seed);
  await recordAttachmentService(orm, registry).add(coordinator, input);
  await orm.delete(exampleItems).where(eq(exampleItems.id, item));

  await recordAttachmentService(orm, {}).deleteLeftovers();

  expect(await storedFileIds(orm)).toHaveLength(1);
});
