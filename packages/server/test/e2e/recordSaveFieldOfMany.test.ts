import type { OptionalModule } from "@getbroccoli/api";
import { parseUuid } from "@getbroccoli/sdk";
import { anyOf, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import { listRecords, type FieldDescription } from "@getbroccoli/sdk/records";
import { onTestFinished } from "vitest";

import { databaseFor, expect, test, TestEnv, type Browser } from "#test/support";

test("records.saveFieldOfMany saves each record the caller may change, names the rest in refusedIds and returns the values before", async () => {
  const { browser, orm } = await startDepot();
  const [first, second, locked] = await orm
    .insert(visits)
    .values([
      { title: "First visit", notes: "A" },
      { title: "Second visit", notes: "B" },
      { title: "Locked visit", notes: "C" },
    ])
    .returning();

  const response = await saveFieldOfMany(
    browser,
    "notes",
    [first!, locked!, second!].map(({ id }) => ({ recordId: id, valueJson: "Done" })),
  );

  await expectSaveResult(
    response,
    [
      { recordId: first!.id, valueJson: "A" },
      { recordId: second!.id, valueJson: "B" },
    ],
    [locked!.id],
  );
  expect(
    await orm.select({ id: visits.id, notes: visits.notes }).from(visits).orderBy(visits.title),
  ).toEqual([
    { id: first!.id, notes: "Done" },
    { id: locked!.id, notes: "C" },
    { id: second!.id, notes: "Done" },
  ]);
});

test("records.saveFieldOfMany refuses more than 500 records and saves none", async () => {
  const { browser, orm } = await startDepot();
  const [visit] = await orm.insert(visits).values({ title: "First visit", notes: "A" }).returning();

  const response = await saveFieldOfMany(
    browser,
    "notes",
    Array.from({ length: 501 }, () => ({ recordId: visit!.id, valueJson: "Done" })),
  );

  const body = (await response.json()) as {
    data: { records: { saveFieldOfMany: { error: unknown } } };
  };
  expect(body.data.records.saveFieldOfMany.error).toEqual({
    __typename: "InvalidInputError",
    fields: [{ field: "values", code: "too_many" }],
  });
  expect(await orm.select({ notes: visits.notes }).from(visits)).toEqual([{ notes: "A" }]);
});

test("records.saveFieldOfMany saves a readable link target, refuses unreadable and unknown targets and locked rows", async () => {
  const { browser, orm } = await startDepot();
  const [readable, hidden] = await orm
    .insert(targets)
    .values([{ title: "Readable depot" }, { title: "Hidden depot" }])
    .returning();
  const [first, second, hiddenVisit, unknownVisit, locked] = await orm
    .insert(visits)
    .values([
      { title: "First visit" },
      { title: "Second visit" },
      { title: "Hidden target visit", targetId: readable!.id },
      { title: "Unknown target visit", targetId: readable!.id },
      { title: "Locked visit" },
    ])
    .returning();
  const response = await saveFieldOfMany(browser, "target", [
    { recordId: first!.id, valueJson: readable!.id },
    { recordId: second!.id, valueJson: readable!.id },
    { recordId: hiddenVisit!.id, valueJson: hidden!.id },
    { recordId: unknownVisit!.id, valueJson: "00000000-0000-4000-8000-000000000099" },
    { recordId: locked!.id, valueJson: readable!.id },
  ]);

  await expectSaveResult(
    response,
    [
      { recordId: first!.id, valueJson: null },
      { recordId: second!.id, valueJson: null },
    ],
    [hiddenVisit!.id, unknownVisit!.id, locked!.id],
  );
  const rows = await orm.select({ targetId: visits.targetId }).from(visits).orderBy(visits.title);
  expect(rows.map(({ targetId }) => targetId)).toEqual([
    readable!.id,
    readable!.id,
    null,
    readable!.id,
    readable!.id,
  ]);
  const savedChange = linkChange(null, readable!.id, null, "Readable depot");
  expect(await historyOf(browser, first!.id)).toEqual([savedChange]);
  expect(await historyOf(browser, second!.id)).toEqual([savedChange]);
  for (const row of [hiddenVisit!, unknownVisit!, locked!]) {
    expect(await historyOf(browser, row.id)).toEqual([]);
  }
});

test("records.saveFieldOfMany clears a set link and records the previous target in history", async () => {
  const { browser, orm } = await startDepot();
  const [target] = await orm.insert(targets).values({ title: "Readable depot" }).returning();
  const [visit] = await orm
    .insert(visits)
    .values({ title: "First visit", targetId: target!.id })
    .returning();

  const response = await saveFieldOfMany(browser, "target", [
    { recordId: visit!.id, valueJson: null },
  ]);

  await expectSaveResult(response, [{ recordId: visit!.id, valueJson: target!.id }], []);
  expect(await orm.select({ targetId: visits.targetId }).from(visits)).toEqual([
    { targetId: null },
  ]);
  expect(await historyOf(browser, visit!.id)).toEqual([
    linkChange(target!.id, null, "Readable depot", null),
  ]);
});

async function startDepot() {
  const env = await TestEnv.start({ modules: [depot] });
  onTestFinished(() => env.stop());
  const { browser } = await env.signInAsOwner();
  const orm = databaseFor(env);
  await createTables(orm);
  return { browser, orm };
}

async function expectSaveResult(
  response: Response,
  saved: { recordId: string; valueJson: string | null }[],
  refusedIds: string[],
) {
  expect(await response.json()).toEqual({
    data: { records: { saveFieldOfMany: { saved, refusedIds, error: null } } },
  });
}

function linkChange(
  oldValue: string | null,
  newValue: string | null,
  oldLabel: string | null,
  newLabel: string | null,
) {
  return { field: "target", oldValue, newValue, oldLabel, newLabel };
}

function saveFieldOfMany(
  browser: Browser,
  field: string,
  values: { recordId: string; valueJson: string | null }[],
) {
  return browser.graphql(
    `mutation($input: RecordSaveFieldOfManyInput!) {
      records {
        saveFieldOfMany(input: $input) {
          saved { recordId valueJson }
          refusedIds
          error { __typename ... on InvalidInputError { fields { field code } } }
        }
      }
    }`,
    { input: { recordType: "acme.depot.Visit", field, values } },
  );
}

async function createTables(orm: ReturnType<typeof databaseFor>) {
  await orm.execute(
    sql`create table test_bulk_visits (id uuid primary key default uuidv7(), title text not null, notes text, target_id uuid)`,
  );
  await orm.execute(
    sql`create table test_bulk_targets (id uuid primary key default uuidv7(), title text not null)`,
  );
}

async function historyOf(browser: Browser, recordId: string) {
  const response = await browser.graphql(
    `query History($id: ID!) {
      recordHistory(recordType: "acme.depot.Visit", recordId: $id) {
        edges { node { changes { field oldValue newValue oldLabel newLabel } } }
      }
    }`,
    { id: recordId },
  );
  const body = (await response.json()) as {
    data: { recordHistory: { edges: { node: { changes: unknown[] } }[] } };
  };
  expect(body).not.toHaveProperty("errors");
  return body.data.recordHistory.edges.flatMap(({ node }) => node.changes);
}

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    "acme.depot.Visit": true;
    "acme.depot.Target": true;
  }
}

declare module "@getbroccoli/sdk/security" {
  interface PermissionObjects {
    "acme.depot.visit": true;
    "acme.depot.target": true;
  }
}

const visits = pgTable("test_bulk_visits", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  title: text().notNull(),
  notes: text(),
  targetId: uuid("target_id"),
});
const targets = pgTable("test_bulk_targets", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  title: text().notNull(),
});
const storage = {
  table: visits,
  id: visits.id,
  columns: { title: visits.title, notes: visits.notes, target: visits.targetId },
};
const fields: FieldDescription[] = [
  { name: "title", label: "Title", kind: "text" },
  { name: "notes", label: "Notes", kind: "text" },
  { name: "target", label: "Target", kind: "link", to: "acme.depot.Target" },
];
const depot: OptionalModule = {
  definition: {
    id: "acme.depot",
    version: "1.0.0",
    sdkRange: SDK_VERSION,
    dependsOn: [],
    create: ({ orm }) => {
      const read = async (ids: readonly string[]) =>
        (await orm.select().from(visits).where(anyOf(visits.id, ids))).map(toRecord);
      const loadTargets = async (ids: readonly string[], visibleOnly: boolean) =>
        (await orm.select().from(targets).where(anyOf(targets.id, ids)))
          .filter(({ title }) => !visibleOnly || !title.startsWith("Hidden"))
          .map(toTargetRecord);
      return {
        name: "acme.depot",
        recordTypes: {
          "acme.depot.Visit": {
            graphqlType: "RecordRow",
            canonicalId: parseUuid,
            loadRecords: async (ids) => new Map((await read(ids)).map((row) => [row.id, row])),
            readableIds: async (_ctx, ids) => new Set((await read(ids)).map(({ id }) => id)),
            editableIds: async (ctx, ids) =>
              ctx.user?.isOwner
                ? new Set(
                    (await read(ids))
                      .filter(({ title }) => !title.startsWith("Locked"))
                      .map(({ id }) => id),
                  )
                : new Set(),
            editableFields: ["title", "notes", "target"],
            port: {
              label: "Visit",
              labelPlural: "Visits",
              object: "acme.depot.visit",
              title: "title",
              fields,
              storage,
              list: (ctx, args) =>
                listRecords(ctx, args, {
                  ...storage,
                  db: orm,
                  title: visits.title,
                  scope: { object: "acme.depot.visit" },
                  fields,
                  toRecord,
                }),
              read: async (_ctx, ids) => new Map((await read(ids)).map((row) => [row.id, row])),
            },
          },
          "acme.depot.Target": {
            graphqlType: "RecordRow",
            canonicalId: parseUuid,
            loadRecords: async (ids) =>
              new Map((await loadTargets(ids, false)).map((row) => [row.id, row])),
            readableIds: async (_ctx, ids) =>
              new Set((await loadTargets(ids, true)).map(({ id }) => id)),
            port: {
              label: "Target",
              labelPlural: "Targets",
              object: "acme.depot.target",
              title: "title",
              fields: [{ name: "title", label: "Title", kind: "text" as const }],
              list: () => Promise.reject(new Error("Unexpected list")),
              read: async (_ctx, ids) =>
                new Map((await loadTargets(ids, true)).map((row) => [row.id, row])),
            },
          },
        },
      };
    },
  },
};

function toRecord({ id, title, notes, targetId }: typeof visits.$inferSelect) {
  return { id, title, values: { title, notes, target: targetId } };
}

function toTargetRecord({ id, title }: typeof targets.$inferSelect) {
  return { id, title, values: { title } };
}
