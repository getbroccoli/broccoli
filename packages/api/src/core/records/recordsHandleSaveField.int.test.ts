import { anyOf, eq, type Orm, ormOf, pgTable, sql, text, type Tx, uuid } from "@getbroccoli/sdk/db";
import {
  listRecords,
  type FieldDescription,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { EMPLOYEE, expect, OWNER, recordsHandle, test } from "#test/support";

test("saves the normalized field value and writes one history line", async ({ orm, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);

  await transact((tx) =>
    records.saveField(OWNER, tx, {
      recordType,
      recordId,
      field: "description",
      value: "  Fixed  ",
    }),
  );

  expect(await read()).toMatchObject({ title: "Original", description: "Fixed" });
  const { edges } = await records.readHistory(OWNER, recordType, recordId, {});
  expect(edges.map(({ node }) => node)).toMatchObject([
    {
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      changes: [{ field: "description", oldValue: "Open", newValue: "Fixed" }],
    },
  ]);
});

test("passes the change and its transaction to fieldSaved", async ({ orm, transact }) => {
  const saved: unknown[] = [];
  const { records, recordId } = await issueRecords(orm, async (_ctx, tx, change) => {
    const [row] = await ormOf(tx).select().from(issues).where(eq(issues.id, change.recordId));
    saved.push({ change, description: row?.description });
  });

  await transact((tx) =>
    records.saveField(OWNER, tx, { recordType, recordId, field: "description", value: "Fixed" }),
  );

  expect(saved).toEqual([
    {
      change: { recordId, field: "description", oldValue: "Open", newValue: "Fixed" },
      description: "Fixed",
    },
  ]);
});

test.for([
  { reason: "a field outside editableFields", ctx: OWNER, field: "title", value: "Renamed" },
  { reason: "an id outside editableIds", ctx: EMPLOYEE, field: "description", value: "Fixed" },
  { reason: "an invalid text value", ctx: OWNER, field: "description", value: 7 },
  { reason: "an unknown choice option", ctx: OWNER, field: "status", value: "lost" },
  { reason: "null for a required field", ctx: OWNER, field: "status", value: null },
])("refuses $reason without changing the row", async ({ ctx, field, value }, { orm, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);

  await expect(
    transact((tx) => records.saveField(ctx, tx, { recordType, recordId, field, value })),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [expect.objectContaining({ field })],
  });

  expect(await read()).toMatchObject({ title: "Original", description: "Open", status: "planned" });
});

test("skips writing an unchanged normalized value", async ({ orm, transact }) => {
  const changes: unknown[] = [];
  const { records, recordId } = await issueRecords(orm, (_ctx, _tx, change) => {
    changes.push(change);
    return Promise.resolve();
  });
  const rowVersion = () =>
    orm
      .select({ version: sql<string>`xmin::text` })
      .from(issues)
      .where(eq(issues.id, recordId));
  const before = await rowVersion();

  await transact((tx) =>
    records.saveField(OWNER, tx, { recordType, recordId, field: "description", value: "  Open  " }),
  );

  expect(await rowVersion()).toEqual(before);
  expect((await records.readHistory(OWNER, recordType, recordId, {})).edges).toEqual([]);
  expect(changes).toEqual([]);
});

test("rolls back the field and its history when fieldSaved throws", async ({ orm, transact }) => {
  const { records, recordId, read } = await issueRecords(orm, () =>
    Promise.reject(new Error("Cannot finish the issue")),
  );

  await expect(
    transact((tx) =>
      records.saveField(OWNER, tx, { recordType, recordId, field: "description", value: "Fixed" }),
    ),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [expect.objectContaining({ field: "description" })],
  });

  expect(await read()).toMatchObject({ description: "Open" });
  expect((await records.readHistory(OWNER, recordType, recordId, {})).edges).toEqual([]);
});

test("saves several fields in one history line", async ({ orm, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);

  await transact((tx) =>
    records.saveFields(OWNER, tx, {
      recordType,
      recordId,
      values: { description: "Fixed", status: "closed" },
    }),
  );

  expect(await read()).toMatchObject({ description: "Fixed", status: "closed" });
  const { edges } = await records.readHistory(OWNER, recordType, recordId, {});
  expect(edges.map(({ node }) => node)).toMatchObject([
    {
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
    },
  ]);
  const changes = edges[0]!.node.changes;
  expect(changes).toHaveLength(2);
  expect(changes.find(({ field }) => field === "description")).toMatchObject({
    oldValue: "Open",
    newValue: "Fixed",
  });
  expect(changes.find(({ field }) => field === "status")).toMatchObject({
    oldValue: "planned",
    newValue: "closed",
    oldLabel: "Planned",
    newLabel: "Closed",
  });
});

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    "acme.issues.Issue": true;
  }
}

const recordType = "acme.issues.Issue";
const issues = pgTable("test_issues", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  title: text().notNull(),
  description: text(),
  status: text().notNull(),
});
const storage = {
  table: issues,
  id: issues.id,
  columns: { title: issues.title, description: issues.description, status: issues.status },
};
const fields: FieldDescription[] = [
  { name: "title", label: "Title", kind: "text" },
  { name: "description", label: "Description", kind: "text" },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    required: true,
    options: [
      { id: "planned", label: "Planned" },
      { id: "closed", label: "Closed" },
    ],
  },
];

type FieldSaved = (
  ctx: SecurityContext,
  tx: Tx,
  change: { recordId: string; field: string; oldValue: unknown; newValue: unknown },
) => Promise<void>;

async function issueRecords(orm: Orm, fieldSaved?: FieldSaved) {
  await orm.execute(sql`
    create table test_issues (
      id uuid primary key default uuidv7(), title text not null, description text, status text not null
    )
  `);
  const [issue] = await orm
    .insert(issues)
    .values({ title: "Original", description: "Open", status: "planned" })
    .returning({ id: issues.id });
  const recordId = issue!.id;
  const registration = issueType(orm, fieldSaved);

  return {
    records: recordsHandle(orm, { [recordType]: registration }),
    recordId,
    read: async () => (await registration.port.read(OWNER, [recordId])).get(recordId)?.values,
  };
}

function issueType(orm: Orm, fieldSaved?: FieldSaved) {
  const read = async (ids: readonly string[]) =>
    (await orm.select().from(issues).where(anyOf(issues.id, ids))).map(toRecord);
  return {
    graphqlType: "RecordRow",
    canonicalId: (id) => id,
    loadRecords: async (ids) => new Map((await read(ids)).map((row) => [row.id, row])),
    readableIds: async (_ctx, ids) => new Set((await read(ids)).map(({ id }) => id)),
    editableIds: async (ctx, ids) =>
      ctx.user?.isOwner ? new Set((await read(ids)).map(({ id }) => id)) : new Set(),
    editableFields: ["description", "status"],
    fieldSaved,
    port: {
      label: "Issue",
      labelPlural: "Issues",
      object: "example",
      title: "title",
      fields,
      storage,
      list: (ctx, args) =>
        listRecords(ctx, args, {
          db: orm,
          ...storage,
          title: issues.title,
          scope: { object: "example" },
          fields,
          toRecord,
        }),
      read: async (_ctx, ids) => new Map((await read(ids)).map((row) => [row.id, row])),
    },
  } satisfies RecordTypeRegistration;
}

function toRecord({ id, title, description, status }: typeof issues.$inferSelect) {
  return { id, title, values: { title, description, status } };
}
