import { todayInUtc } from "@getbroccoli/sdk/dates";
import { anyOf, type Orm, ormOf, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import type { FieldDescription, RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { Grant } from "@getbroccoli/sdk/security";

import {
  EXAMPLE_SHARED_VALUES,
  employeeDirectory,
  employmentRepository,
  expect,
  recordsHandle,
  signedIn,
  test,
} from "#test/support";

test("a report-scoped save respects a reporting line removed in the same transaction", async ({
  orm,
  seed,
  transact,
}) => {
  const [manager, report] = await Promise.all([seed.employee(), seed.employee()]);
  await seed.manager(report.id, manager.id);
  const { records, read } = await items(orm, { ownerId: report.id, shared: "true" });
  const asManager = () => signedIn(orm, { employeeId: manager.id, grants: [UPDATE_ALL_REPORTS] });
  await transact((tx) =>
    records.saveField(asManager(), tx, { ...target, field: "notes", value: "Planned" }),
  );
  const ctx = asManager();

  await transact(async (tx) => {
    await employmentRepository(tx).setManagers(new Map([[report.id, null]]), todayInUtc());
    expect(await employeeDirectory(orm).reportsBelow(manager.id)).toEqual([
      { id: report.id, depth: 1 },
    ]);
    await expect(
      records.saveField(ctx, tx, { ...target, field: "notes", value: "Changed" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  expect(await employeeDirectory(orm).reportsBelow(manager.id)).toEqual([]);
  expect(await read()).toMatchObject({ notes: "Planned" });
});

test("a report-scoped delete respects a reporting line removed in the same transaction", async ({
  orm,
  seed,
  transact,
}) => {
  const [manager, report] = await Promise.all([seed.employee(), seed.employee()]);
  await seed.manager(report.id, manager.id);
  const { records, read } = await items(orm, { ownerId: report.id, shared: "true" });
  const ctx = signedIn(orm, { employeeId: manager.id, grants: [DELETE_DIRECT_REPORTS] });

  await transact(async (tx) => {
    await employmentRepository(tx).setManagers(new Map([[report.id, null]]), todayInUtc());
    await expect(records.delete(ctx, tx, target)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  expect(await read()).toMatchObject({ id: target.recordId });
});

const target = { recordType: "example", recordId: "00000000-0000-4000-8000-000000000001" } as const;
const UPDATE_ALL_REPORTS: Grant = {
  key: "example.update.all_reports",
  object: "example",
  actions: ["update"],
  scope: "all_reports",
  fields: "*",
};
const DELETE_DIRECT_REPORTS: Grant = {
  key: "example.delete.direct_reports",
  object: "example",
  actions: ["delete"],
  scope: "direct_reports",
};
const table = pgTable("test_items", {
  id: uuid().primaryKey(),
  title: text().notNull(),
  notes: text(),
  shared: text().notNull(),
  ownerId: uuid("owner_id").notNull(),
});
const fields: FieldDescription[] = [
  { name: "title", label: "Title", kind: "text" },
  { name: "notes", label: "Notes", kind: "text" },
  { name: "shared", label: "Shared", kind: "text", required: true },
];

/** One item of an `example` type whose `shared` column is its registered property. */
async function items(orm: Orm, item: { ownerId: string; shared: string }) {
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
    permissions: { object: "example", editableFields: ["notes"] },
    subjectsOf: async (ids) => new Map((await rows(ids)).map(({ id, ownerId }) => [id, ownerId])),
    property: {
      name: "shared",
      values: EXAMPLE_SHARED_VALUES,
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
      storage: {
        table,
        id: table.id,
        columns: { title: table.title, notes: table.notes, shared: table.shared },
      },
      list: () => Promise.reject(new Error("Unexpected list")),
      read: (_ctx, ids) => loadRecords(ids),
    },
  };
  return {
    records: recordsHandle(orm, { example: registration }),
    read: async () => (await rows([target.recordId]))[0],
  };
}
