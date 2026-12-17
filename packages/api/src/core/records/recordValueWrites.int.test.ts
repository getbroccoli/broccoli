import { anyOf, eq, type Orm, ormOf, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import type { FieldDescription, RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { Grant } from "@getbroccoli/sdk/security";

import {
  EXAMPLE_SHARED_VALUES,
  expect,
  labelServices,
  lockWait,
  recordsHandle,
  signedIn,
  SYSTEM,
  test,
} from "#test/support";

test("saves an unshared item's notes with an update grant narrowed to unshared items", async ({
  orm,
  seed,
  transact,
}) => {
  const { id } = await seed.employee();
  const { records, read } = await items(orm, { ownerId: id, shared: "false" });
  const ctx = signedIn(orm, {
    employeeId: id,
    grants: [{ ...UPDATE_SELF, onlyRecords: UNSHARED }],
  });

  await transact((tx) => records.saveField(ctx, tx, { ...target, field: "notes", value: "Done" }));

  expect(await read()).toMatchObject({ notes: "Done" });
});

test("refuses saving an unshared item's notes with a plain update grant", async ({
  orm,
  seed,
  transact,
}) => {
  const { id } = await seed.employee();
  const { records, read } = await items(orm, { ownerId: id, shared: "false" });
  const ctx = signedIn(orm, { employeeId: id, grants: [UPDATE_SELF] });

  await expect(
    transact((tx) => records.saveField(ctx, tx, { ...target, field: "notes", value: "Done" })),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await read()).toMatchObject({ notes: null });
});

test("deletes an unshared item with a delete grant narrowed to unshared items", async ({
  orm,
  seed,
  transact,
}) => {
  const { id } = await seed.employee();
  const { records, read } = await items(orm, { ownerId: id, shared: "false" });
  const ctx = signedIn(orm, {
    employeeId: id,
    grants: [{ ...DELETE_SELF, onlyRecords: UNSHARED }],
  });

  await transact((tx) => records.delete(ctx, tx, target));

  expect(await read()).toBeUndefined();
});

test("refuses deleting an unshared item with a plain delete grant", async ({
  orm,
  seed,
  transact,
}) => {
  const { id } = await seed.employee();
  const { records, read } = await items(orm, { ownerId: id, shared: "false" });
  const ctx = signedIn(orm, { employeeId: id, grants: [DELETE_SELF] });

  await expect(transact((tx) => records.delete(ctx, tx, target))).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You can't delete this item.",
  });
  expect(await read()).toBeDefined();
});

test.for([
  { reach: "the old and the new value", narrowed: true, plain: true, saved: true },
  { reach: "only the old value", narrowed: true, plain: false, saved: false },
  { reach: "only the new value", narrowed: false, plain: true, saved: false },
])(
  "sharing an item with update grants reaching $reach saves: $saved",
  async ({ narrowed, plain, saved }, { orm, seed, transact }) => {
    const { id } = await seed.employee();
    const { records, read } = await items(orm, { ownerId: id, shared: "false" });
    const grants = [
      ...(narrowed
        ? [{ ...UPDATE_SELF, key: "example.update.unshared", onlyRecords: UNSHARED }]
        : []),
      ...(plain ? [UPDATE_SELF] : []),
    ];
    const ctx = signedIn(orm, { employeeId: id, grants });

    const share = transact((tx) =>
      records.saveField(ctx, tx, { ...target, field: "shared", value: "true" }),
    );

    if (saved) await share;
    else await expect(share).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await read()).toMatchObject({ shared: saved ? "true" : "false" });
  },
);

test("refuses a normalized sensitive destination even when the property has a different name", async ({
  orm,
  seed,
  transact,
}) => {
  const { id } = await seed.employee();
  const { records, read } = await items(orm, { ownerId: id, shared: "true" }, "visibility");
  const ctx = signedIn(orm, { employeeId: id, grants: [UPDATE_SELF] });

  await expect(
    transact((tx) => records.saveField(ctx, tx, { ...target, field: "shared", value: " false " })),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await read()).toMatchObject({ shared: "true" });
});

test("allows a padded destination when the normalized property value is ordinary", async ({
  orm,
  seed,
  transact,
}) => {
  const { id } = await seed.employee();
  const { records, read } = await items(orm, { ownerId: id, shared: "team" });
  const ctx = signedIn(orm, { employeeId: id, grants: [UPDATE_SELF] });

  await transact((tx) =>
    records.saveField(ctx, tx, { ...target, field: "shared", value: " true " }),
  );

  expect(await read()).toMatchObject({ shared: "true" });
});

test("a plain field save respects a sensitive value stored in the same transaction", async ({
  orm,
  seed,
  transact,
}) => {
  const { id } = await seed.employee();
  const { records, read } = await items(orm, { ownerId: id, shared: "true" });
  const ctx = signedIn(orm, { employeeId: id, grants: [UPDATE_SELF] });

  await expect(
    transact(async (tx) => {
      await ormOf(tx).update(table).set({ shared: "false" }).where(eq(table.id, target.recordId));
      await records.saveField(ctx, tx, { ...target, field: "notes", value: "Changed" });
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await read()).toMatchObject({ notes: null });
});

test("a self-scoped delete respects a reassignment made in the same transaction", async ({
  orm,
  seed,
  transact,
}) => {
  const { id } = await seed.employee();
  const other = await seed.employee();
  const { records, read } = await items(orm, { ownerId: id, shared: "true" });
  const ctx = signedIn(orm, { employeeId: id, grants: [DELETE_SELF] });

  await expect(
    transact(async (tx) => {
      await ormOf(tx).update(table).set({ ownerId: other.id }).where(eq(table.id, target.recordId));
      await records.delete(ctx, tx, target);
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await read()).toMatchObject({ ownerId: id });
});

test("a label replacement waiting on a lock respects the committed reassignment", async ({
  orm,
  seed,
  transact,
}) => {
  const { id } = await seed.employee();
  const other = await seed.employee();
  const { records } = await items(orm, { ownerId: id, shared: "true" });
  const ctx = signedIn(orm, {
    employeeId: id,
    grants: [
      { key: "example.read.self", object: "example", actions: ["read"], scope: "self" },
      { ...UPDATE_SELF, fields: ["notes"] },
    ],
  });
  const { labels } = labelServices(orm);
  const { id: labelId } = await labels.create(await seed.owner(), { name: "Bug" });
  const wait = lockWait(orm);
  const reassign = transact(async (tx) => {
    const db = ormOf(tx);
    await db.update(table).set({ ownerId: other.id }).where(eq(table.id, target.recordId));
    // Replacement also locks the label, so both versions wait for the same commit.
    await db.execute(sql`select id from labels where id = ${labelId} for update`);
    await wait.hold(tx);
  });

  const [reassigned, replacement] = await wait.during(reassign, () =>
    records.setLabels(ctx, target.recordType, target.recordId, [labelId]),
  );

  expect(reassigned).toEqual({ status: "fulfilled", value: undefined });
  expect(replacement).toMatchObject({ status: "rejected", reason: { code: "FORBIDDEN" } });
  expect(await records.listLabels(SYSTEM, target.recordType, [target.recordId])).toEqual(
    new Map([[target.recordId, []]]),
  );
});

const target = { recordType: "example", recordId: "00000000-0000-4000-8000-000000000001" } as const;
const UNSHARED = { shared: ["false"] };
const UPDATE_SELF: Grant = {
  key: "example.update.self",
  object: "example",
  actions: ["update"],
  scope: "self",
  fields: "*",
};
const DELETE_SELF: Grant = {
  key: "example.delete.self",
  object: "example",
  actions: ["delete"],
  scope: "self",
};
const table = pgTable("test_items", {
  id: uuid().primaryKey(),
  title: text().notNull(),
  notes: text(),
  shared: text().notNull(),
  ownerId: uuid("owner_id").notNull(),
});
const storage = {
  table,
  id: table.id,
  columns: { title: table.title, notes: table.notes, shared: table.shared },
};
const fields: FieldDescription[] = [
  { name: "title", label: "Title", kind: "text" },
  { name: "notes", label: "Notes", kind: "text" },
  { name: "shared", label: "Shared", kind: "text", required: true },
];

/** One item of an `example` type whose `shared` column is its registered property. */
async function items(orm: Orm, item: { ownerId: string; shared: string }, propertyName = "shared") {
  await orm.execute(
    sql`create table test_items (id uuid primary key, title text not null, notes text, shared text not null, owner_id uuid not null)`,
  );
  await orm.insert(table).values({ id: target.recordId, title: "Item", ...item });
  const rows = (ids: readonly string[]) => orm.select().from(table).where(anyOf(table.id, ids));
  const loadRecords = async (ids: readonly string[]) =>
    new Map(
      (await rows(ids)).map(({ id, title, notes, shared }) => [
        id,
        { id, title, values: { title, notes, shared } },
      ]),
    );
  const registration: RecordTypeRegistration = {
    graphqlType: "RecordRow",
    canonicalId: (id) => id,
    loadRecords,
    permissions: { object: "example", editableFields: ["notes", "shared"] },
    subjectsOf: async (ids) => new Map((await rows(ids)).map(({ id, ownerId }) => [id, ownerId])),
    labels: true,
    property: {
      name: propertyName,
      values: [...EXAMPLE_SHARED_VALUES, { value: "team", label: "Team", sensitive: false }],
      readRecords: async (ids, tx) => {
        const query = ormOf(tx ?? orm)
          .select()
          .from(table)
          .where(anyOf(table.id, ids));
        return new Map(
          (await (tx ? query.for("update") : query)).map(
            ({ id, ownerId, title, notes, shared }) => [
              id,
              {
                subject: ownerId,
                value: shared,
                record: { id, title, values: { title, notes, shared } },
              },
            ],
          ),
        );
      },
      expression: sql`${table.shared}`,
    },
    port: {
      label: "Item",
      labelPlural: "Items",
      object: "example",
      title: "title",
      fields,
      storage,
      list: () => Promise.reject(new Error("Unexpected list")),
      read: (_ctx, ids) => loadRecords(ids),
    },
  };
  return {
    records: recordsHandle(orm, { example: registration }),
    read: async () => (await rows([target.recordId]))[0],
  };
}
