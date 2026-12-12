import { ApplicationError } from "@getbroccoli/sdk";
import { anyOf, eq, type Orm, ormOf, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import {
  listRecords,
  type FieldDescription,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";

import {
  EMPLOYEE,
  employeeRecordType,
  employeeRepository,
  expect,
  OWNER,
  recordsHandle,
  signedIn,
  test,
} from "#test/support";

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

test("saves assignee through the assigneeId column property", async ({ orm, seed, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);
  const assignee = await seed.employee();

  await transact((tx) =>
    records.saveField(OWNER, tx, { recordType, recordId, field: "assignee", value: assignee.id }),
  );

  expect(await read()).toMatchObject({ assignee: assignee.id });
});

test("refuses an owner's agent with only read scope", async ({ orm, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);
  const agent = signedIn(orm, {
    employeeId: null,
    profiles: ["OWNER"],
    agentConnection: { id: "connection-1", scopes: ["broccoli:read"] },
  });

  await expect(
    transact((tx) =>
      records.saveField(agent, tx, { recordType, recordId, field: "description", value: "Fixed" }),
    ),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
  expect(await read()).toMatchObject({ description: "Open" });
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

test("refuses a link to a deleted record", async ({ orm, seed, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);
  const reporter = await seed.employee();
  await transact((tx) => employeeRepository(tx).delete(reporter.id));

  await expect(
    transact((tx) =>
      records.saveField(OWNER, tx, { recordType, recordId, field: "reporter", value: reporter.id }),
    ),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "reporter", code: "not_found" }],
  });
  expect(await read()).toMatchObject({ reporter: null });
});

test.for(["", " \t\n "])(
  "stores optional markdown %j as null",
  async (value, { orm, transact }) => {
    const { records, recordId, read } = await issueRecords(orm);

    await transact((tx) =>
      records.saveField(OWNER, tx, { recordType, recordId, field: "notes", value }),
    );

    expect(await read()).toMatchObject({ notes: null });
  },
);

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

test("reports a field refusal when fieldSaved throws an ApplicationError", async ({
  orm,
  transact,
}) => {
  const message = "Cannot finish the issue";
  const { records, recordId, read } = await issueRecords(orm, () =>
    Promise.reject(new ApplicationError("CONFLICT", message)),
  );

  await expect(
    transact((tx) =>
      records.saveField(OWNER, tx, { recordType, recordId, field: "description", value: "Fixed" }),
    ),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "description", code: "refused", message }],
  });

  expect(await read()).toMatchObject({ description: "Open" });
  expect((await records.readHistory(OWNER, recordType, recordId, {})).edges).toEqual([]);
});

test("rethrows a plain fieldSaved error and rolls back", async ({ orm, transact }) => {
  const error = new Error("Hook failed");
  const { records, recordId, read } = await issueRecords(orm, () => Promise.reject(error));

  await expect(
    transact((tx) =>
      records.saveField(OWNER, tx, { recordType, recordId, field: "description", value: "Fixed" }),
    ),
  ).rejects.toBe(error);

  expect(await read()).toMatchObject({ description: "Open" });
  expect((await records.readHistory(OWNER, recordType, recordId, {})).edges).toEqual([]);
});

test("saves a batch with an aliased column and one history line", async ({
  orm,
  seed,
  transact,
}) => {
  const { records, recordId, read } = await issueRecords(orm);
  const assignee = await seed.employee();
  const values = { description: "Fixed", status: "closed", assignee: assignee.id };

  await transact((tx) => records.saveFields(OWNER, tx, { recordType, recordId, values }));

  expect(await read()).toMatchObject(values);
  const { edges } = await records.readHistory(OWNER, recordType, recordId, {});
  expect(edges.map(({ node }) => node)).toMatchObject([
    {
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
    },
  ]);
  const changes = edges[0]!.node.changes;
  expect(changes).toHaveLength(3);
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
  assigneeId: uuid("assignee_id"),
  reporter: uuid(),
  notes: text(),
});
const storage = {
  table: issues,
  id: issues.id,
  columns: {
    title: issues.title,
    description: issues.description,
    status: issues.status,
    assignee: issues.assigneeId,
    reporter: issues.reporter,
    notes: issues.notes,
  },
};
const fields: FieldDescription[] = [
  { name: "title", label: "Title", kind: "text" },
  { name: "description", label: "Description", kind: "text" },
  { name: "assignee", label: "Assignee", kind: "person" },
  { name: "reporter", label: "Reporter", kind: "link", to: "employee" },
  { name: "notes", label: "Notes", kind: "markdown" },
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

type FieldSaved = RecordTypeRegistration["fieldSaved"];

async function issueRecords(orm: Orm, fieldSaved?: FieldSaved) {
  await orm.execute(sql`
    create table test_issues (
      id uuid primary key default uuidv7(), title text not null, description text, status text not null,
      assignee_id uuid, reporter uuid, notes text
    )
  `);
  const [issue] = await orm
    .insert(issues)
    .values({ title: "Original", description: "Open", status: "planned", notes: "## Follow up" })
    .returning({ id: issues.id });
  const recordId = issue!.id;
  const registration = issueType(orm, fieldSaved);

  return {
    records: recordsHandle(orm, { [recordType]: registration, employee: employeeRecordType(orm) }),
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
    editableFields: ["description", "status", "assignee", "reporter", "notes"],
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

function toRecord({ id, assigneeId, ...values }: typeof issues.$inferSelect) {
  return { id, title: values.title, values: { ...values, assignee: assigneeId } };
}
