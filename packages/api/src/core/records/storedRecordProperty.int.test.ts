import { boolean, type Orm, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import { recordStorage, storedRecordType } from "@getbroccoli/sdk/records";
import type { Grant, SecurityContext } from "@getbroccoli/sdk/security";

import { expect, signedIn, test } from "#test/support";

const holder = "00000000-0000-4000-8000-0000000000aa";
const secret = "00000000-0000-4000-8000-000000000001";
const one = "00000000-0000-4000-8000-000000000002";
const two = "00000000-0000-4000-8000-000000000003";
const hidden = "00000000-0000-4000-8000-000000000042";
const shown = "00000000-0000-4000-8000-000000000043";

test("a plain all grant sees only shared rows, and a grant narrowed to unshared sees those", async ({
  orm,
}) => {
  const { port } = await notesType(orm, [
    { id: secret, title: "Secret", holder, shared: "false", open: false },
    { id: one, title: "One", holder, shared: "true", open: true },
    { id: two, title: "Two", holder, shared: "true", open: true },
  ]);
  const plain = signedIn(orm, { employeeId: null, grants: [READ_ALL] });
  const narrowed = signedIn(orm, {
    employeeId: null,
    grants: [{ ...READ_ALL, key: "example.read.unshared", onlyRecords: { shared: ["false"] } }],
  });

  expect(await seen(port, plain)).toEqual({
    list: [one, two],
    count: 2,
    groups: [{ value: true, count: 2 }],
    read: [one, two],
  });
  expect(await seen(port, narrowed)).toEqual({
    list: [secret],
    count: 1,
    groups: [{ value: false, count: 1 }],
    read: [secret],
  });
});

test("a sensitive value with no subject stays hidden from a grant narrowed to it", async ({
  orm,
}) => {
  const { port } = await notesType(orm, [
    { id: hidden, title: "Loose", holder: null, shared: "false", open: false },
    { id: shown, title: "Open", holder: null, shared: "true", open: true },
  ]);
  const self = signedIn(orm, { employeeId: holder, grants: [SELF_UNSHARED] });
  const all = signedIn(orm, { employeeId: null, grants: [ALL_UNSHARED] });
  const plain = signedIn(orm, { employeeId: null, grants: [READ_ALL] });
  const none = { list: [], count: 0, groups: [], read: [] };

  expect(await seen(port, self, [hidden, shown])).toEqual(none);
  expect(await seen(port, all, [hidden, shown])).toEqual(none);
  expect(await seen(port, plain, [hidden, shown])).toEqual({
    list: [shown],
    count: 1,
    groups: [{ value: true, count: 1 }],
    read: [shown],
  });
});

test("a read with no grant is empty", async ({ orm }) => {
  const { port } = await notesType(orm, [
    { id: secret, title: "Secret", holder, shared: "false", open: false },
    { id: one, title: "One", holder, shared: "true", open: true },
    { id: two, title: "Two", holder, shared: "true", open: true },
  ]);
  const nobody = signedIn(orm, { employeeId: null, grants: [] });

  expect([...(await port.read(nobody, [secret, one, two])).keys()]).toEqual([]);
  expect((await port.list(nobody, {})).edges).toEqual([]);
});

async function notesType(
  orm: Orm,
  rows: { id: string; title: string; holder: string | null; shared: string; open: boolean }[],
) {
  await orm.execute(
    sql`create table stored_notes (
      id uuid primary key,
      title text not null,
      holder uuid,
      shared text,
      open boolean not null
    )`,
  );
  await orm.insert(notes).values(rows);
  return storedRecordType(orm, {
    storage: recordStorage({
      table: notes,
      id: notes.id,
      columns: { title: notes.title, open: notes.open },
    }),
    permissions: { object: "example", editableFields: [] },
    port: {
      label: "Note",
      labelPlural: "Notes",
      title: "title",
      fields: [
        { name: "title", label: "Title", kind: "text" },
        { name: "open", label: "Open", kind: "boolean", filterable: true, groupable: true },
      ],
    },
    subject: notes.holder,
    count: true,
    property: {
      name: "shared",
      values: [
        { value: "false", label: "Unshared", sensitive: true },
        { value: "true", label: "Shared", sensitive: false },
      ],
      readRecords: () => Promise.resolve(new Map()),
      expression: sql`${notes.shared}`,
    },
  });
}

const notes = pgTable("stored_notes", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  holder: uuid("holder"),
  shared: text("shared"),
  open: boolean("open").notNull(),
});

const READ_ALL: Grant = {
  key: "example.read.all",
  object: "example",
  actions: ["read"],
  scope: "all",
};

const SELF_UNSHARED: Grant = {
  key: "example.read.self.unshared",
  object: "example",
  actions: ["read"],
  scope: "self",
  onlyRecords: { shared: ["false"] },
};

const ALL_UNSHARED: Grant = {
  ...READ_ALL,
  key: "example.read.unshared",
  onlyRecords: { shared: ["false"] },
};

async function seen(
  port: ReturnType<typeof storedRecordType>["port"],
  ctx: SecurityContext,
  ids: readonly string[] = [secret, one, two],
) {
  const list = (await port.list(ctx, {})).edges.map(({ node }) => node.id);
  const groups = [...(await port.groups!(ctx, { field: "open" }))].sort((left, right) =>
    String(left.value).localeCompare(String(right.value)),
  );
  const read = [...(await port.read(ctx, ids)).keys()].sort();
  return { list, count: await port.count!(ctx, {}), groups, read };
}
