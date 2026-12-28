import { ApplicationError } from "@getbroccoli/sdk";
import { anyOf, boolean, eq, type Orm, ormOf, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import type {
  FieldDescription,
  RecordFieldSave,
  RecordTypeRegistration,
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
  const change = fieldChange(recordId, "description", "  Fixed  ");
  await transact((tx) => records.saveField(OWNER, tx, change));

  expect(await read()).toMatchObject({ title: "Original", description: "Fixed" });
  const { edges } = await records.readHistory(OWNER, recordType, recordId, {});
  expect(edges).toHaveLength(1);
  expect(edges[0]?.node).toMatchObject({
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    changes: [{ field: "description", oldValue: "Open", newValue: "Fixed" }],
  });
});

test("passes the change and its transaction to fieldSaved", async ({ orm, transact }) => {
  const saved: unknown[] = [];
  const { records, recordId } = await issueRecords(orm, async (_ctx, tx, change) => {
    const [row] = await ormOf(tx).select().from(issues).where(eq(issues.id, change.recordId));
    saved.push({ ...change, description: row?.description });
  });

  const change: RecordFieldSave = { recordType, recordId, field: "description", value: "Fixed" };
  await transact((tx) => records.saveField(OWNER, tx, change));

  expect(saved).toEqual([
    { recordId, field: "description", oldValue: "Open", newValue: "Fixed", description: "Fixed" },
  ]);
});

test("refuses a value past the field's limit, and keeps an old one over it", async ({
  orm,
  transact,
}) => {
  const { records, recordId, read } = await issueRecords(orm);
  const old = "A description from before the limit";
  await orm.update(issues).set({ description: old });
  const save = (value: string) =>
    transact((tx) => records.saveField(OWNER, tx, fieldChange(recordId, "description", value)));

  await save(old);
  await expect(save("A new description over the limit")).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "description", code: "too_long" }],
  });
  expect(await read()).toMatchObject({ description: old });
});

test("saves assignee through the assigneeId column property", async ({ orm, seed, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);
  const assignee = await seed.employee();
  const change: RecordFieldSave = { recordType, recordId, field: "assignee", value: assignee.id };
  await transact((tx) => records.saveField(OWNER, tx, change));

  expect(await read()).toMatchObject({ assignee: assignee.id });
});

test("refuses a value the table keeps unique and another record has", async ({ orm, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);
  await orm.execute(sql`create unique index on test_issues (lower(description))`);
  await orm.insert(issues).values({ title: "Other", description: "Fixed", status: "planned" });

  const save = transact((tx) =>
    records.saveField(OWNER, tx, fieldChange(recordId, "description", "FIXED")),
  );

  await expect(save).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Another issue already has this description.",
    fieldErrors: [{ field: "description", code: "taken" }],
  });
  expect(await read()).toMatchObject({ description: "Open" });
});

test("refuses an owner's agent with only read scope", async ({ orm, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);
  const agent = signedIn(orm, {
    employeeId: null,
    profiles: ["OWNER"],
    agentConnection: { id: "connection-1", scopes: ["broccoli:read"] },
  });
  const change: RecordFieldSave = { recordType, recordId, field: "description", value: "Fixed" };

  await expect(transact((tx) => records.saveField(agent, tx, change))).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
  expect(await read()).toMatchObject({ description: "Open" });
});

const cannotChangeIssue = {
  field: "description",
  value: "Fixed",
  code: "not_editable",
  message: "You can't change this issue.",
};

test.for([
  { reason: "a field outside editableFields", field: "title", value: "Renamed", code: "unknown" },
  { reason: "an id outside editableIds", ...cannotChangeIssue, ctx: EMPLOYEE },
  { reason: "a missing record", ...cannotChangeIssue, id: "00000000-0000-4000-8000-000000000000" },
  { reason: "an invalid text value", field: "description", value: 7, code: "invalid" },
  { reason: "an unknown choice option", field: "status", value: "lost", code: "invalid_value" },
  { reason: "null for a required field", field: "status", value: null, code: "required" },
  { reason: "null for an optional boolean", field: "flagged", value: null, code: "invalid" },
] as const)("refuses $reason without changing the row", async (row, { orm, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);
  const before = await read();
  const ctx = "ctx" in row ? row.ctx : OWNER;
  const id = "id" in row ? row.id : recordId;
  const change = fieldChange(id, row.field, row.value);

  await expect(transact((tx) => records.saveField(ctx, tx, change))).rejects.toMatchObject({
    code: "INVALID_INPUT",
    ...("message" in row ? { message: row.message } : {}),
    fieldErrors: [{ field: row.field, code: row.code }],
  });

  expect(await read()).toEqual(before);
});

test.for([
  { reason: "a deleted employee", deleted: true },
  { reason: "an employee the caller may not read", deleted: false },
] as const)(
  "refuses a link to $reason without changing the row",
  async ({ deleted }, { orm, seed, transact }) => {
    const { records, recordId, read } = await issueRecords(orm);
    const reporter = await seed.employee(deleted ? {} : { firstName: "Hidden" });
    if (deleted) await transact((tx) => employeeRepository(tx).delete(reporter.id));
    const change = fieldChange(recordId, "reporter", reporter.id);

    await expect(transact((tx) => records.saveField(OWNER, tx, change))).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "reporter", code: "not_found" }],
    });
    expect(await read()).toMatchObject({ reporter: null });
  },
);

test("saves a link to a readable employee", async ({ orm, seed, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);
  const reporter = await seed.employee();
  await transact((tx) =>
    records.saveField(OWNER, tx, fieldChange(recordId, "reporter", reporter.id)),
  );

  expect(await read()).toMatchObject({ reporter: reporter.id });
});

test("refuses the save when the old linked title cannot be read", async ({
  orm,
  seed,
  transact,
}) => {
  const { records, recordId, read } = await issueRecords(orm);
  const reporter = await seed.employee({ firstName: "Unreachable" });
  await orm.update(issues).set({ reporter: reporter.id });

  const save = transact((tx) =>
    records.saveField(OWNER, tx, fieldChange(recordId, "reporter", null)),
  );

  await expect(save).rejects.toThrow("People are unreachable");
  expect(await read()).toMatchObject({ reporter: reporter.id });
});

test.for(["", " \t\n "])(
  "stores optional markdown %j as null",
  async (value, { orm, transact }) => {
    const { records, recordId, read } = await issueRecords(orm);
    await transact((tx) => records.saveField(OWNER, tx, fieldChange(recordId, "notes", value)));

    expect(await read()).toMatchObject({ notes: null });
  },
);

test("skips writing an unchanged normalized value", async ({ orm, transact }) => {
  const changes: unknown[] = [];
  const { records, recordId } = await issueRecords(orm, (_ctx, _tx, change) => {
    changes.push(change);
    return Promise.resolve();
  });
  const version = sql<string>`xmin::text`;
  const rowVersion = () => orm.select({ version }).from(issues).where(eq(issues.id, recordId));
  const before = await rowVersion();
  const change: RecordFieldSave = { recordType, recordId, field: "description", value: "  Open  " };
  await transact((tx) => records.saveField(OWNER, tx, change));

  expect(await rowVersion()).toEqual(before);
  expect((await records.readHistory(OWNER, recordType, recordId, {})).edges).toEqual([]);
  expect(changes).toEqual([]);
});

test("reports a field refusal for a hook's ApplicationError", async ({ orm, transact }) => {
  const message = "Cannot finish the issue";
  const { records, recordId, read } = await issueRecords(orm, () =>
    Promise.reject(new ApplicationError("CONFLICT", message)),
  );
  const change: RecordFieldSave = { recordType, recordId, field: "description", value: "Fixed" };

  await expect(transact((tx) => records.saveField(OWNER, tx, change))).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "description", code: "refused", message }],
  });

  expect(await read()).toMatchObject({ description: "Open" });
  expect((await records.readHistory(OWNER, recordType, recordId, {})).edges).toEqual([]);
});

test("rethrows a plain fieldSaved error and rolls back", async ({ orm, transact }) => {
  const error = new Error("Hook failed");
  const { records, recordId, read } = await issueRecords(orm, () => Promise.reject(error));
  const change: RecordFieldSave = { recordType, recordId, field: "description", value: "Fixed" };

  await expect(transact((tx) => records.saveField(OWNER, tx, change))).rejects.toBe(error);

  expect(await read()).toMatchObject({ description: "Open" });
  expect((await records.readHistory(OWNER, recordType, recordId, {})).edges).toEqual([]);
});

test("saves an aliased field in a batch", async ({ orm, seed, transact }) => {
  const { records, recordId, read } = await issueRecords(orm);
  const assignee = await seed.employee();
  const values = { description: "Fixed", status: "closed", assignee: assignee.id };

  await transact((tx) => records.saveFields(OWNER, tx, { recordType, recordId, values }));

  expect(await read()).toMatchObject(values);
  const { edges } = await records.readHistory(OWNER, recordType, recordId, {});
  expect(edges).toHaveLength(1);
  expect(edges[0]?.node).toMatchObject({
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
  });
  const changes = edges[0]!.node.changes;
  expect(changes).toHaveLength(3);
  const changeOf = (field: string) => changes.find((one) => one.field === field);
  expect(changeOf("description")).toMatchObject({ oldValue: "Open", newValue: "Fixed" });
  expect(changeOf("status")).toMatchObject({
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
  flagged: boolean().default(true),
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
    flagged: issues.flagged,
  },
};
const fields: FieldDescription[] = [
  { name: "title", label: "Title", kind: "text" },
  { name: "description", label: "Description", kind: "text", maxLength: 20 },
  { name: "assignee", label: "Assignee", kind: "person" },
  { name: "reporter", label: "Reporter", kind: "link", to: "employee" },
  { name: "notes", label: "Notes", kind: "markdown" },
  { name: "flagged", label: "Flagged", kind: "boolean" },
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

async function issueRecords(orm: Orm, fieldSaved?: RecordTypeRegistration["fieldSaved"]) {
  await orm.execute(
    sql`create table test_issues (id uuid primary key default uuidv7(), title text not null, description text, status text not null, assignee_id uuid, reporter uuid, notes text, flagged boolean default true)`,
  );
  const [{ id: recordId } = { id: "" }] = await orm
    .insert(issues)
    .values({ title: "Original", description: "Open", status: "planned", notes: "## Follow up" })
    .returning({ id: issues.id });
  const registration = issueType(orm, fieldSaved);
  const employee = employeeRecordType(orm);
  if (!("permissions" in employee)) throw new Error("Expected a scoped employee type");

  return {
    records: recordsHandle(orm, {
      [recordType]: registration,
      employee: {
        ...employee,
        port: {
          label: "Person",
          labelPlural: "People",
          title: "name",
          fields: [],
          list: () => Promise.reject(new Error("Unexpected list")),
          read: async (_ctx, ids) => {
            const people = await employeeRepository(orm).findByIds(ids);
            if (people.some(({ firstName }) => firstName === "Unreachable")) {
              throw new Error("People are unreachable");
            }
            return new Map(
              people
                .filter(({ firstName }) => firstName !== "Hidden")
                .map(({ id, firstName }) => [id, { id, title: firstName, values: {} }]),
            );
          },
        },
      },
    }),
    recordId,
    read: async () => (await registration.port.read(OWNER, [recordId])).get(recordId)?.values,
  };
}

function issueType(orm: Orm, fieldSaved?: RecordTypeRegistration["fieldSaved"]) {
  const read = async (ids: readonly string[]) =>
    (await orm.select().from(issues).where(anyOf(issues.id, ids))).map(toRecord);
  return {
    graphqlType: "RecordRow",
    canonicalId: (id) => id,
    loadRecords: async (ids) => new Map((await read(ids)).map((row) => [row.id, row])),
    readableIds: async (_ctx, ids) => new Set((await read(ids)).map(({ id }) => id)),
    editableIds: async (ctx, ids) =>
      ctx.user?.isOwner ? new Set((await read(ids)).map(({ id }) => id)) : new Set(),
    editableFields: ["description", "status", "assignee", "reporter", "notes", "flagged"],
    fieldSaved,
    port: {
      label: "Issue",
      labelPlural: "Issues",
      object: "example",
      title: "title",
      fields,
      storage,
      list: () => Promise.reject(new Error("Unexpected list")),
      read: async (_ctx, ids) => new Map((await read(ids)).map((row) => [row.id, row])),
    },
  } satisfies RecordTypeRegistration;
}

function toRecord({ id, assigneeId, ...values }: typeof issues.$inferSelect) {
  return { id, title: values.title, values: { ...values, assignee: assigneeId } };
}

function fieldChange(recordId: string, field: string, value: unknown): RecordFieldSave {
  return { recordType, recordId, field, value };
}
