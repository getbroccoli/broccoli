import {
  anyOf,
  eq,
  type Orm,
  ormOf,
  pgTable,
  sql,
  text,
  type Transact,
  uuid,
} from "@getbroccoli/sdk/db";
import { listRecords, type FieldDescription, type RecordPort } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  expect,
  fileStorage,
  labelServices,
  OWNER,
  recordsHandle,
  signedIn,
  test,
} from "#test/support";

import { recordAttachmentRepository, recordColourRepository } from "./db";

test("deletes an issue, its attachment, label link and colour while keeping its history", async ({
  orm,
  seed,
  transact,
}) => {
  const { records, read, countLabelLinks } = await labelledIssue(orm, transact, await seed.owner());
  const caller = issueDeleter(orm);
  const attachment = await transact((tx) =>
    records.trusted(tx).addAttachment(OWNER, {
      ...target,
      name: "issue.pdf",
      bytes: Buffer.from("%PDF-1.7\n"),
    }),
  );
  const attachments = recordAttachmentRepository(orm);
  const { fileId } = (await attachments.findById(attachment.id))!;
  const colours = recordColourRepository(orm);
  await colours.save(target.recordType, target.recordId, "green");

  await transact((tx) => records.delete(caller, tx, target));

  expect(await read()).toBeUndefined();
  const { edges } = await records.readHistory(caller, target.recordType, target.recordId, {});
  expect(edges.map(({ node }) => node.operation).sort()).toEqual(["DELETED", "UPDATED", "UPDATED"]);
  expect(await attachments.findById(attachment.id)).toBeNull();
  expect(await fileStorage.readFile(orm, fileId)).toBeNull();
  expect(await countLabelLinks()).toBe(0);
  expect(await colours.find(target.recordType, [target.recordId])).toEqual(new Map());
});

test("refuses a delete vetoed by the module and preserves the issue, attachment, label link and history", async ({
  orm,
  seed,
  transact,
}) => {
  const { records, read, countLabelLinks } = await labelledIssue(orm, transact, await seed.owner());
  const caller = issueDeleter(orm);
  await orm.execute(sql`
    create function keep_issue() returns trigger language plpgsql as $$
    begin
      return null;
    end;
    $$
  `);
  await orm.execute(sql`
    create trigger keep_issue before delete on test_issues
    for each row execute function keep_issue()
  `);
  const bytes = Buffer.from("%PDF-1.7\n");
  const attachment = await transact((tx) =>
    records.trusted(tx).addAttachment(OWNER, { ...target, name: "issue.pdf", bytes }),
  );
  const attachments = recordAttachmentRepository(orm);
  const link = (await attachments.findById(attachment.id))!;
  const readHistory = () => records.readHistory(caller, target.recordType, target.recordId, {});
  const history = await readHistory();

  await expect.soft(transact((tx) => records.delete(caller, tx, target))).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You can't delete this issue.",
  });

  expect.soft(await read()).toEqual({ id: target.recordId, title: "Original" });
  expect.soft(await attachments.findById(attachment.id)).toEqual(link);
  expect.soft((await fileStorage.readFile(orm, link.fileId))?.content).toEqual(bytes);
  expect.soft(await countLabelLinks()).toBe(1);
  expect(await readHistory()).toEqual(history);
});

test("refuses a caller without a delete grant", async ({ orm, transact }) => {
  const { records, read } = await issueRecords(orm);
  const caller = signedIn(orm, {
    employeeId: null,
    grants: [
      {
        key: "example.edit.all",
        object: "example",
        actions: ["read", "update"],
        scope: "all",
        fields: ["*"],
      },
    ],
  });

  await expect(transact((tx) => records.delete(caller, tx, target))).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(await read()).toBeDefined();
});

test("refuses a readable issue outside deletableIds", async ({ orm, transact }) => {
  const { registration, read } = await issueRecords(orm);
  const records = recordsHandle(orm, {
    [target.recordType]: {
      ...registration,
      readableIds: async (ctx, ids) => new Set((await registration.port.read(ctx, ids)).keys()),
      deletableIds: () => Promise.resolve(new Set<string>()),
    },
  });

  await expect(transact((tx) => records.delete(OWNER, tx, target))).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You can't delete this issue.",
  });
  expect(await read()).toBeDefined();
});

test("refuses to delete an issue that is gone", async ({ orm, transact }) => {
  const { records } = await issueRecords(orm);
  await transact((tx) => ormOf(tx).delete(issues).where(eq(issues.id, target.recordId)));

  await expect(transact((tx) => records.delete(OWNER, tx, target))).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You can't delete this issue.",
  });
});

test("refuses a connected agent without write scope", async ({ orm, transact }) => {
  const { records, read } = await issueRecords(orm);
  const agent = signedIn(orm, {
    employeeId: null,
    profiles: ["OWNER"],
    agentConnection: { id: "connection-1", scopes: ["broccoli:read"] },
  });

  await expect(transact((tx) => records.delete(agent, tx, target))).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
  expect(await read()).toBeDefined();
});

const target = {
  recordType: "acme.issues.Issue",
  recordId: "00000000-0000-4000-8000-000000000001",
} as const;
const issues = pgTable("test_issues", { id: uuid().primaryKey(), title: text().notNull() });
const storage = { table: issues, id: issues.id, columns: { title: issues.title } };
const fields: FieldDescription[] = [{ name: "title", label: "Title", kind: "text" }];

function issueDeleter(orm: Orm) {
  return signedIn(orm, {
    employeeId: null,
    grants: [
      { key: "example.delete.all", object: "example", actions: ["read", "delete"], scope: "all" },
    ],
  });
}

async function labelledIssue(orm: Orm, transact: Transact, owner: SecurityContext) {
  const issue = await issueRecords(orm);
  const { labels } = labelServices(orm);
  const label = await labels.create(owner, { name: "Bug" });
  await transact((tx) =>
    issue.records.trusted(tx).setLabels(owner, target.recordType, target.recordId, [label.id]),
  );
  const countLabelLinks = async () => (await labels.countByLabel(owner)).get(label.id) ?? 0;
  return { ...issue, countLabelLinks };
}

async function issueRecords(orm: Orm) {
  await orm.execute(sql`create table test_issues (id uuid primary key, title text not null)`);
  await orm.insert(issues).values({ id: target.recordId, title: "Original" });

  const rows = (ids: readonly string[]) => orm.select().from(issues).where(anyOf(issues.id, ids));
  const loadRecords = async (ids: readonly string[]) =>
    new Map((await rows(ids)).map((row) => [row.id, toRecord(row)]));
  const port: RecordPort & { object: "example" } = {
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
    read: (_ctx, ids) => loadRecords(ids),
  };
  const registration = {
    graphqlType: "RecordRow",
    canonicalId: (id: string) => id,
    loadRecords,
    attachments: true,
    labels: true,
    port,
  };
  const records = recordsHandle(orm, {
    [target.recordType]: {
      ...registration,
      permissions: { object: "example", editableFields: ["title"] },
      subjectsOf: async (ids) => new Map((await rows(ids)).map(({ id }) => [id, "public"])),
    },
  });
  return { records, registration, read: async () => (await rows([target.recordId]))[0] };
}

function toRecord({ id, title }: typeof issues.$inferSelect) {
  return { id, title, values: { title } };
}
