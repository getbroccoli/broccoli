import {
  assetPages,
  expect,
  ITEM_TYPE,
  privateItems,
  recordsHandle,
  signedIn,
  SYSTEM,
  test,
} from "#test/support";
import { itemRepository } from "../db";

test("an assignee holding Item owner creates an unshared item assigned to them", async ({
  orm,
  seed,
  transact,
}) => {
  const { assignee, reportId, registry } = await privateItems(orm, seed);

  await transact((tx) => recordsHandle(orm, registry).create(assignee, tx, newItem("D-1")));

  const [created] = await itemRepository(orm).findByReferences(["D-1"]);
  expect(created).toMatchObject({ assigneeId: reportId, shared: "false" });
  const history = await recordsHandle(orm, registry).readHistory(
    SYSTEM,
    ITEM_TYPE,
    created!.id,
    {},
  );
  expect(history.edges.map(({ node }) => node.operation)).toEqual(["CREATED"]);
});

test("refuses creating an item for a manager without Item owner", async ({
  orm,
  seed,
  transact,
}) => {
  const { manager, registry } = await privateItems(orm, seed);

  await expect(
    transact((tx) => recordsHandle(orm, registry).create(manager, tx, newItem("D-1"))),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect(await itemRepository(orm).findByReferences(["D-1"])).toEqual([]);
});

test("an assignee holding Item owner changes the notes of their unshared item", async ({
  orm,
  seed,
  transact,
}) => {
  const { assignee, unshared, registry } = await privateItems(orm, seed);

  await transact((tx) =>
    recordsHandle(orm, registry).saveField(assignee, tx, notesOf(unshared, "Mine")),
  );

  expect(await itemRepository(orm).findByIds([unshared])).toMatchObject([{ notes: "Mine" }]);
});

test("a plain update grant on every item cannot change an unshared item's notes", async ({
  orm,
  seed,
  transact,
}) => {
  const { editor, unshared, registry } = await privateItems(orm, seed);

  await expect(
    transact((tx) =>
      recordsHandle(orm, registry).saveField(editor, tx, notesOf(unshared, "Theirs")),
    ),
  ).rejects.toMatchObject({ name: "ApplicationError" });

  expect(await itemRepository(orm).findByIds([unshared])).toMatchObject([{ notes: null }]);
});

test("a plain update grant on every item changes an item's notes once it is shared", async ({
  orm,
  seed,
  transact,
}) => {
  const { editor, unshared, registry, setShared } = await privateItems(orm, seed);
  await setShared(unshared, "true");

  await transact((tx) =>
    recordsHandle(orm, registry).saveField(editor, tx, notesOf(unshared, "Theirs")),
  );

  expect(await itemRepository(orm).findByIds([unshared])).toMatchObject([{ notes: "Theirs" }]);
});

test("an assignee holding Item owner deletes their unshared item", async ({
  orm,
  seed,
  transact,
}) => {
  const { assignee, unshared, registry } = await privateItems(orm, seed);

  await transact((tx) =>
    recordsHandle(orm, registry).delete(assignee, tx, {
      recordType: ITEM_TYPE,
      recordId: unshared,
    }),
  );

  expect(await itemRepository(orm).findByIds([unshared])).toEqual([]);
});

test("refuses a colleague holding Item owner deleting someone else's unshared item", async ({
  orm,
  seed,
  transact,
}) => {
  const { colleague, unshared, registry } = await privateItems(orm, seed);

  await expect(
    transact((tx) =>
      recordsHandle(orm, registry).delete(colleague, tx, {
        recordType: ITEM_TYPE,
        recordId: unshared,
      }),
    ),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect(await itemRepository(orm).findByIds([unshared])).toHaveLength(1);
});

test("an assignee shares their item, which their manager then reads", async ({ orm, seed }) => {
  const { assignee, manager, unshared, registry } = await privateItems(orm, seed);
  const { service } = assetPages(orm, seed);

  await service.call(assignee, { action: "acme.example.shareItem", values: { itemId: unshared } });

  expect(await itemRepository(orm).findByIds([unshared])).toMatchObject([{ shared: "true" }]);
  expect([...(await registry[ITEM_TYPE].port!.read(manager, [unshared])).keys()]).toEqual([
    unshared,
  ]);
  const history = await recordsHandle(orm, registry).readHistory(SYSTEM, ITEM_TYPE, unshared, {});
  expect(history.edges.map(({ node }) => node)).toMatchObject([
    { operation: "UPDATED", changes: [{ field: "shared", oldValue: "false", newValue: "true" }] },
  ]);
});

test("sharing an unreadable shared item gives the same refusal as a missing item", async ({
  orm,
  seed,
}) => {
  const { colleague, shared } = await privateItems(orm, seed);
  const { service } = assetPages(orm, seed);
  const missing = "00000000-0000-4000-8000-000000000001";

  for (const itemId of [missing, shared]) {
    await expect(
      service.call(colleague, { action: "acme.example.shareItem", values: { itemId } }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "There is no such item." });
  }
});

test("sharing an already shared and readable item adds no history", async ({ orm, seed }) => {
  const { assignee, shared, registry } = await privateItems(orm, seed);
  const { service } = assetPages(orm, seed);

  await service.call(assignee, { action: "acme.example.shareItem", values: { itemId: shared } });

  const history = await recordsHandle(orm, registry).readHistory(SYSTEM, ITEM_TYPE, shared, {});
  expect(history.edges).toEqual([]);
});

test("refuses sharing for a plain update grant on every item, which reaches no unshared item", async ({
  orm,
  seed,
}) => {
  const { editor, unshared } = await privateItems(orm, seed);
  const { service } = assetPages(orm, seed);

  await expect(
    service.call(editor, { action: "acme.example.shareItem", values: { itemId: unshared } }),
  ).rejects.toMatchObject({ name: "ApplicationError" });

  expect(await itemRepository(orm).findByIds([unshared])).toMatchObject([{ shared: "false" }]);
});

test("refuses sharing for an assignee whose update grants reach only unshared items", async ({
  orm,
  seed,
}) => {
  const { itemOwnerGrants, reportId, unshared } = await privateItems(orm, seed);
  const { service } = assetPages(orm, seed);
  const assignee = signedIn(orm, {
    employeeId: reportId,
    grants: itemOwnerGrants.filter(({ key }) => key !== "acme.example.item.own_update"),
  });

  await expect(
    service.call(assignee, { action: "acme.example.shareItem", values: { itemId: unshared } }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect(await itemRepository(orm).findByIds([unshared])).toMatchObject([{ shared: "false" }]);
});

const notesOf = (recordId: string, value: string) =>
  ({ recordType: ITEM_TYPE, recordId, field: "notes", value }) as const;

function newItem(reference: string) {
  return { recordType: ITEM_TYPE, values: { reference } } as const;
}
