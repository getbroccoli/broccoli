import { pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import { listRecords } from "@getbroccoli/sdk/records";
import type { Grant } from "@getbroccoli/sdk/security";

import {
  expect,
  ownerWith,
  recordAttachmentService,
  sharedExampleRegistration,
  signedIn,
  SYSTEM,
  test,
} from "#test/support";

import { createRecordHistoryReaderService } from ".";

test("a plain grant gives access to a shared record but not to an unshared one of the same subject", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const { registry } = ownRecords(id);
  const ctx = signedIn(orm, { employeeId: id, grants: [UPDATE_SELF, DELETE_SELF] });

  const access = await createRecordHistoryReaderService(orm, registry).readAccess(ctx, "example", [
    "shared",
    "unshared",
  ]);

  expect(access).toEqual(
    new Map([
      ["shared", { canUpdate: true, canDelete: true, editableFields: ["title", "notes"] }],
      ["unshared", NO_ACCESS],
    ]),
  );
});

test("a grant narrowed to unshared records gives access to them with its own fields", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const { registry } = ownRecords(id);
  const ctx = signedIn(orm, {
    employeeId: id,
    grants: [
      { ...UPDATE_SELF, fields: ["notes"], onlyRecords: UNSHARED },
      { ...DELETE_SELF, onlyRecords: UNSHARED },
    ],
  });

  const access = await createRecordHistoryReaderService(orm, registry).readAccess(ctx, "example", [
    "shared",
    "unshared",
  ]);

  expect(access).toEqual(
    new Map([
      ["shared", NO_ACCESS],
      ["unshared", { canUpdate: true, canDelete: true, editableFields: ["notes"] }],
    ]),
  );
});

test("the owner's plain grants give access to unshared and shared records", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const { registry } = ownRecords(id);
  const owner = ownerWith(orm, [
    { ...UPDATE_SELF, scope: "all" },
    { ...DELETE_SELF, scope: "all" },
  ]);

  const access = await createRecordHistoryReaderService(orm, registry).readAccess(
    owner,
    "example",
    ["shared", "unshared"],
  );

  const full = { canUpdate: true, canDelete: true, editableFields: ["title", "notes"] };
  expect(access).toEqual(
    new Map([
      ["shared", full],
      ["unshared", full],
    ]),
  );
});

test("a plain grant gives access to an unshared record once it is shared", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const { registry, values } = ownRecords(id);
  const ctx = signedIn(orm, { employeeId: id, grants: [UPDATE_SELF] });
  const reader = createRecordHistoryReaderService(orm, registry);

  values.set("unshared", "true");
  const access = await reader.readAccess(ctx, "example", ["unshared"]);

  expect(access.get("unshared")).toMatchObject({ canUpdate: true });
});

test("hides an unshared record's attachments from a plain reader until it is shared", async ({
  orm,
  transact,
}) => {
  const { registry, values } = ownRecords("public");
  const attachments = recordAttachmentService(orm, registry);
  const { id } = await transact((tx) => attachments.addTrusted(SYSTEM, tx, PDF));
  const ctx = signedIn(orm, { employeeId: null, grants: [READ_ALL] });

  await expect(attachments.list(ctx, "example", "unshared", {})).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(await attachments.readDownload(ctx, id)).toBeNull();
  values.set("unshared", "true");
  expect((await attachments.list(ctx, "example", "unshared", {})).edges).toHaveLength(1);
  expect(await attachments.readDownload(ctx, id)).not.toBeNull();
});

test("adds attachments to an unshared record only with grants narrowed to it", async ({ orm }) => {
  const { registry } = ownRecords("public");
  const attachments = recordAttachmentService(orm, registry);
  const plain = signedIn(orm, { employeeId: null, grants: [READ_ALL, UPDATE_ALL] });
  const narrowed = signedIn(orm, {
    employeeId: null,
    grants: [
      { ...READ_ALL, onlyRecords: UNSHARED },
      { ...UPDATE_ALL, onlyRecords: UNSHARED },
    ],
  });

  await expect(attachments.authorizeAdd(plain, "example", "unshared")).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await expect(attachments.authorizeAdd(narrowed, "example", "unshared")).resolves.toBeUndefined();
});

test("the SQL list hides a null property from ordinary readers but shows it to owner and system", async ({
  orm,
}) => {
  const table = pgTable("test_items", {
    id: uuid().primaryKey(),
    title: text().notNull(),
    shared: text(),
  });
  await orm.execute(
    sql`create table test_items (id uuid primary key, title text not null, shared text)`,
  );
  const shared = "00000000-0000-4000-8000-000000000001";
  const unknown = "00000000-0000-4000-8000-000000000002";
  await orm.insert(table).values([
    { id: shared, title: "Shared", shared: "true" },
    { id: unknown, title: "Unknown", shared: null },
  ]);
  const plain = signedIn(orm, { employeeId: null, grants: [READ_ALL] });
  const { property } = sharedExampleRegistration(new Map(), new Map());
  const listed = async (ctx: typeof plain) => {
    const page = await listRecords<typeof table>(
      ctx,
      {},
      {
        db: orm,
        storage: { table, id: table.id, columns: { title: table.title } },
        title: table.title,
        titleField: "title",
        scope: { object: "example" },
        property: { ...property, expression: sql`${table.shared}` },
        fields: [{ name: "title", label: "Title", kind: "text" }],
        toRecord: ({ id, title }) => ({ id, title, values: { title } }),
      },
    );
    return page.edges.map(({ node }) => node.id);
  };

  expect(await listed(plain)).toEqual([shared]);
  expect(await listed(ownerWith(orm, [READ_ALL]))).toEqual([shared, unknown]);
  expect(await listed(SYSTEM)).toEqual([shared, unknown]);
});

const UNSHARED = { shared: ["false"] };
const NO_ACCESS = { canUpdate: false, canDelete: false, editableFields: [] };
const READ_ALL: Grant = {
  key: "example.read.all",
  object: "example",
  actions: ["read"],
  scope: "all",
};
const UPDATE_ALL: Grant = {
  key: "example.update.all",
  object: "example",
  actions: ["update"],
  scope: "all",
  fields: "*",
};
const UPDATE_SELF: Grant = { ...UPDATE_ALL, key: "example.update.self", scope: "self" };
const DELETE_SELF: Grant = {
  key: "example.delete.self",
  object: "example",
  actions: ["delete"],
  scope: "self",
};
const PDF = {
  recordType: "example",
  recordId: "unshared",
  name: "notes.pdf",
  bytes: Buffer.from("%PDF-1.7\n"),
} as const;

/** A shared and an unshared example record of one subject, with values a test may change. */
function ownRecords(subject: string) {
  const values = new Map([
    ["shared", "true"],
    ["unshared", "false"],
  ]);
  const subjects = new Map([
    ["shared", subject],
    ["unshared", subject],
  ]);
  return { registry: { example: sharedExampleRegistration(values, subjects) }, values };
}
