/* eslint-disable max-lines -- Keep the item port cases on the shared item fixtures. */
import type { Orm } from "@getbroccoli/sdk/db";
import type { FieldChange } from "@getbroccoli/sdk/records";
import { queryCounter } from "@getbroccoli/sdk/testing";

import {
  createRecordHistoryReaderService,
  itemRecordType,
  recordsHandle,
  SYSTEM,
  testTransactor,
  expect,
  seedItem,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

test("returns the caller's own items and items with no assignee", async ({ orm, seed }) => {
  const { sam, own, unassigned } = await assigneeItems(orm, seed);

  const page = await itemPort(orm).list(selfReader(orm, sam), {});

  expect(page.edges.map(({ node }) => node.id)).toEqual([own, unassigned]);
});

test("returns every item to a caller with a read grant on all items", async ({ orm, seed }) => {
  const { own, other, unassigned } = await assigneeItems(orm, seed);

  const page = await itemPort(orm).list(allReader(orm), {});

  expect(page.edges.map(({ node }) => node.id)).toEqual([own, other, unassigned]);
});

test("reads stored field values only for visible items", async ({ orm, seed }) => {
  const { sam, own, other, unassigned } = await assigneeItems(orm, seed);

  const rows = await itemPort(orm).read(selfReader(orm, sam), [
    other,
    own,
    unassigned,
    "00000000-0000-4000-8000-000000000001",
  ]);

  expect(new Set(rows.keys())).toEqual(new Set([own, unassigned]));
  expect(rows.get(own)).toEqual({
    id: own,
    title: "I-1",
    values: {
      reference: "I-1",
      asset: null,
      location: null,
      assignee: sam,
      coordinator: null,
      date,
      status: "planned",
      ...{ notes: null, points: null, cost: null, done: false, members: [] },
    },
  });
});

test("continues by title then id when a page ends between identical titles", async ({ orm }) => {
  const last = await seedItem(orm, { reference: "Z", date });
  const a = await seedItem(orm, { reference: "A", date });
  const b = await seedItem(orm, { reference: "A", date });
  const [firstId, secondId] = [a, b].sort();
  const port = itemPort(orm);
  const reader = allReader(orm);

  const first = await port.list(reader, { first: 1 });
  const second = await port.list(reader, { first: 2, after: first.pageInfo.endCursor });

  expect(first.edges.map(({ node }) => node.id)).toEqual([firstId]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  expect(second.edges.map(({ node }) => node.id)).toEqual([secondId, last]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

test.for([
  ["year zero in date order", "date", [false, "0000-01-01", "A"]],
  ["NUL in the title in date order", "date", [false, "2026-12-04", "A\u0000"]],
  ["NUL in the title in default order", "title", ["A\u0000"]],
] as const)("refuses a cursor with %s", async ([, field, values], { orm }) => {
  const id = "00000000-0000-4000-8000-000000000001";
  const after = Buffer.from(JSON.stringify([field, "ASC", ...values, id])).toString("base64url");
  const order = field === "date" ? { field, direction: "ASC" as const } : undefined;

  await expect(async () =>
    itemPort(orm).list(allReader(orm), { after, order }),
  ).rejects.toMatchObject({
    name: "ApplicationError",
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "after", code: "invalid" }],
  });
});

test("applies scope before the page limit and next-page check", async ({ orm, seed }) => {
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  await seedItem(orm, { reference: "A", assigneeId: ben.id, date });
  await seedItem(orm, { reference: "B", assigneeId: ben.id, date });
  const own = await seedItem(orm, { reference: "C", assigneeId: sam.id, date });
  await seedItem(orm, { reference: "D", assigneeId: ben.id, date });

  const page = await itemPort(orm).list(selfReader(orm, sam.id), { first: 1 });

  expect(page.edges.map(({ node }) => node.id)).toEqual([own]);
  expect(page.pageInfo.hasNextPage).toBe(false);
});

test.for([
  ["status equality", { field: "status", equals: "active" }, ["West-2"]],
  ["status membership", { field: "status", in: ["planned", "done"] }, ["East-1", "East-3"]],
  ["empty dates", { field: "date", isEmpty: true }, ["East-3"]],
  ["nonempty dates", { field: "date", isEmpty: false }, ["East-1", "West-2"]],
  ["a case-insensitive substring", { field: "reference", contains: "AsT-" }, ["East-1", "East-3"]],
  ["an empty membership list", { field: "status", in: [] }, []],
] as const)("filters items by %s", async ([, condition, expected], { orm }) => {
  await seedItem(orm, { reference: "East-1", date, status: "planned" });
  await seedItem(orm, { reference: "West-2", date, status: "active" });
  await seedItem(orm, { reference: "East-3", date: null, status: "done" });

  const page = await itemPort(orm).list(allReader(orm), { filter: [condition] });

  expect(page.edges.map(({ node }) => node.title)).toEqual(expected);
});

test("includes both bounds when filtering items by date", async ({ orm }) => {
  for (const day of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]) {
    await seedItem(orm, { reference: day, date: day });
  }
  const page = await itemPort(orm).list(allReader(orm), {
    filter: [{ field: "date", from: "2026-12-02", to: "2026-12-03" }],
  });

  expect(page.edges.map(({ node }) => node.title)).toEqual(["2026-12-02", "2026-12-03"]);
});

test.for(["%", "_", "\\"])("matches %s literally in a reference", async (character, { orm }) => {
  const match = await seedItem(orm, { reference: `A${character}B`, date });
  await seedItem(orm, { reference: "AxB", date });
  await seedItem(orm, { reference: "AB", date });

  const page = await itemPort(orm).list(allReader(orm), {
    filter: [{ field: "reference", contains: character }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});

test("lists only the items at a company location", async ({ orm, seed }) => {
  const london = await seed.location("London office");
  const leeds = await seed.location("Leeds");
  const inLondon = await seedItem(orm, { reference: "I-1", date, locationId: london.id });
  await seedItem(orm, { reference: "I-2", date, locationId: leeds.id });
  await seedItem(orm, { reference: "I-3", date });

  const page = await itemPort(orm).list(allReader(orm), {
    filter: [{ field: "location", equals: london.id }],
  });

  expect(page.edges.map(({ node }) => [node.id, node.values.location])).toEqual([
    [inLondon, london.id],
  ]);
});

test("searches item titles by case-insensitive literal substring", async ({ orm }) => {
  const match = await seedItem(orm, { reference: "Depot A%_\\B", date });
  await seedItem(orm, { reference: "Depot Ax_\\B", date });
  await seedItem(orm, { reference: "Depot A%x\\B", date });

  const page = await itemPort(orm).list(allReader(orm), { titleContains: "a%_\\b" });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});

test.for([
  { name: "title then notes", search: "dynamic modules" },
  { name: "notes then title", search: "modules dynamic" },
])(
  "matches every search word across the title and searchable notes, $name",
  async ({ search }, { orm }) => {
    const match = await seedItem(orm, {
      reference: "Modules load without restart",
      notes: "Dynamic loading works",
      date,
    });
    await seedItem(orm, { reference: "Static modules", notes: "Loading works", date });
    await seedItem(orm, { reference: "Dynamic pages", notes: "Restart required", date });

    const page = await itemPort(orm).list(allReader(orm), { search });

    expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
  },
);

test("matches search words as case-insensitive literal substrings", async ({ orm }) => {
  const plural = await seedItem(orm, { reference: "Modules", date });
  const singular = await seedItem(orm, { reference: "Module", date });
  const port = itemPort(orm);
  const reader = allReader(orm);

  const modulePage = await port.list(reader, { search: "MODULE" });
  const modulesPage = await port.list(reader, { search: "MODULES" });

  expect(modulePage.edges.map(({ node }) => node.id).sort()).toEqual([plural, singular].sort());
  expect(modulesPage.edges.map(({ node }) => node.id)).toEqual([plural]);
});

test("matches a multi-word search in either the title or the notes", async ({ orm }) => {
  const inTitle = await seedItem(orm, { reference: "Issue 12 is broken", date });
  const inNotes = await seedItem(orm, { reference: "Bug", notes: "See issue 12", date });
  await seedItem(orm, { reference: "Issue 13", notes: "See ticket 14", date });

  const page = await itemPort(orm).list(allReader(orm), { search: "ISSUE 12" });

  expect(page.edges.map(({ node }) => node.id).sort()).toEqual([inNotes, inTitle].sort());
});

test.for(["%", "_", "\\"])(
  "matches %s literally in the title and searchable notes",
  async (character, { orm }) => {
    const inTitle = await seedItem(orm, {
      reference: `Title ${character}`,
      notes: "Plain",
      date,
    });
    const inNotes = await seedItem(orm, {
      reference: "Notes",
      notes: `Note ${character}`,
      date,
    });
    await seedItem(orm, { reference: "Other", notes: "Wildcard", date });

    const page = await itemPort(orm).list(allReader(orm), { search: character });

    expect(page.edges.map(({ node }) => node.id).sort()).toEqual([inNotes, inTitle].sort());
  },
);

test.for([
  { name: "no", search: undefined },
  { name: "an empty", search: "" },
  { name: "a whitespace", search: "   " },
  { name: "a line-break", search: "\t\n" },
])("returns the normal first page with $name search", async ({ search }, { orm }) => {
  const first = await seedItem(orm, { reference: "A", date });
  const second = await seedItem(orm, { reference: "B", date });
  await seedItem(orm, { reference: "C", date });
  const port = itemPort(orm);
  const reader = allReader(orm);

  const page = await port.list(reader, { search, first: 2 });

  expect(page.edges.map(({ node }) => node.id)).toEqual([first, second]);
  expect(page.pageInfo.hasNextPage).toBe(true);
});

test("combines a search with a filter and a title search", async ({ orm }) => {
  const match = await seedItem(orm, {
    reference: "Report A",
    status: "planned",
    notes: "Urgent",
    date,
  });
  await seedItem(orm, { reference: "Report B", status: "done", notes: "Urgent", date });
  await seedItem(orm, { reference: "Memo C", status: "planned", notes: "Urgent", date });
  await seedItem(orm, { reference: "Report D", status: "planned", notes: "Calm", date });

  const page = await itemPort(orm).list(allReader(orm), {
    filter: [{ field: "status", equals: "planned" }],
    titleContains: "report",
    search: "urgent",
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});

test("pages search results in the requested order with a limit and next-page cursor", async ({
  orm,
}) => {
  const first = await seedItem(orm, {
    reference: "Match 1",
    notes: "needle",
    date: "2026-12-01",
  });
  const second = await seedItem(orm, {
    reference: "Match 2",
    notes: "needle",
    date: "2026-12-02",
  });
  const third = await seedItem(orm, {
    reference: "Match 3",
    notes: "needle",
    date: "2026-12-03",
  });
  await seedItem(orm, { reference: "Match early", notes: "haystack", date: "2026-11-30" });
  const port = itemPort(orm);
  const reader = allReader(orm);
  const order = { field: "date", direction: "ASC" as const };

  const page = await port.list(reader, { search: "needle", order, first: 2 });
  expect(page.edges.map(({ node }) => node.id)).toEqual([first, second]);
  expect(page.pageInfo.hasNextPage).toBe(true);

  const next = await port.list(reader, {
    search: "needle",
    order,
    first: 2,
    after: page.pageInfo.endCursor,
  });
  expect(next.edges.map(({ node }) => node.id)).toEqual([third]);
  expect(next.pageInfo.hasNextPage).toBe(false);
});

test("applies viewer scope before search and the page limit", async ({ orm, seed }) => {
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  await seedItem(orm, {
    reference: "A Ben",
    assigneeId: ben.id,
    notes: "needle",
    date,
  });
  const own = await seedItem(orm, {
    reference: "B Own",
    assigneeId: sam.id,
    notes: "needle",
    date,
  });

  const page = await itemPort(orm).list(selfReader(orm, sam.id), { search: "needle", first: 1 });

  expect(page.edges.map(({ node }) => node.id)).toEqual([own]);
  expect(page.pageInfo.hasNextPage).toBe(false);
});

test("searches only the items the reader may see", async ({ orm, seed }) => {
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  const own = await seedItem(orm, {
    reference: "A Own",
    assigneeId: sam.id,
    notes: "needle",
    date,
  });
  const other = await seedItem(orm, {
    reference: "B Other",
    assigneeId: ben.id,
    notes: "needle",
    date,
  });
  const unassigned = await seedItem(orm, {
    reference: "C Unassigned",
    notes: "needle",
    date,
  });
  const port = itemPort(orm);

  const selfPage = await port.list(selfReader(orm, sam.id), { search: "needle" });
  const allPage = await port.list(allReader(orm), { search: "needle" });

  expect(selfPage.edges.map(({ node }) => node.id)).toEqual([own, unassigned]);
  expect(allPage.edges.map(({ node }) => node.id)).toEqual([own, other, unassigned]);
});

test("counts the readable items matching a search", async ({ orm, seed }) => {
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  await seedItem(orm, { reference: "Own", assigneeId: sam.id, notes: "needle", date });
  await seedItem(orm, { reference: "Other", assigneeId: ben.id, notes: "needle", date });
  await seedItem(orm, { reference: "Unassigned", notes: "needle", date });
  await seedItem(orm, { reference: "No match", assigneeId: sam.id, notes: "haystack", date });
  const port = itemPort(orm);
  const self = selfReader(orm, sam.id);
  const all = allReader(orm);

  const selfCount = await port.count!(self, { search: "needle" });
  const allCount = await port.count!(all, { search: "needle" });

  expect(selfCount).toBe(2);
  expect(allCount).toBe(3);
  expect(selfCount).toBe((await port.list(self, { search: "needle" })).edges.length);
  expect(allCount).toBe((await port.list(all, { search: "needle" })).edges.length);
});

test("searches the title without a searchable flag", async ({ orm }) => {
  const match = await seedItem(orm, { reference: "Unique heading", notes: "Calm", date });
  await seedItem(orm, { reference: "Plain title", notes: "Dynamic needle", date });

  const page = await itemPort(orm).list(allReader(orm), { search: "heading" });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});

test("returns only normal field values when a search matches notes", async ({ orm }) => {
  await seedItem(orm, { reference: "Plain title", notes: "Dynamic needle", date });

  const page = await itemPort(orm).list(allReader(orm), { search: "dynamic" });

  expect(page.edges).toHaveLength(1);
  expect(page.edges[0]!.node.values).toEqual({
    reference: "Plain title",
    asset: null,
    location: null,
    assignee: null,
    coordinator: null,
    date,
    status: "planned",
    notes: "Dynamic needle",
    points: null,
    cost: null,
    done: false,
    members: [],
  });
});

test("counts readable items matching a filter and title search", async ({ orm, seed }) => {
  const { sam } = await assigneeItems(orm, seed);
  await seedItem(orm, { reference: "Special", assigneeId: sam, date, status: "done" });
  const port = itemPort(orm),
    readable = selfReader(orm, sam),
    all = allReader(orm);
  expect(await port.count!(readable, {})).toBe((await port.list(readable, {})).edges.length);
  expect(await port.count!(all, { filter: [{ field: "status", equals: "done" }] })).toBe(1);
  expect(await port.count!(all, { titleContains: "i-2" })).toBe(1);
});

test.for(["ASC", "DESC"] as const)(
  "pages by date %s, then reference and id, with undated items last",
  async (direction, { orm }) => {
    const later = await seedItem(orm, { reference: "C", date: "2026-12-05" });
    const b = await seedItem(orm, { reference: "B", date });
    const a1 = await seedItem(orm, { reference: "A", date });
    const a2 = await seedItem(orm, { reference: "A", date });
    const undatedA = await seedItem(orm, { reference: "A", date: null });
    const undatedB = await seedItem(orm, { reference: "B", date: null });
    const tied = [...[a1, a2].sort(), b];
    const dated = direction === "ASC" ? [...tied, later] : [later, ...tied];
    const expected = [...dated, undatedA, undatedB];
    const port = itemPort(orm);
    const reader = allReader(orm);
    const order = { field: "date", direction };
    let after: string | null = null;

    for (const id of expected) {
      const page = await port.list(reader, { order, first: 1, after });

      expect(page.edges.map(({ node }) => node.id)).toEqual([id]);
      expect(page.pageInfo.hasNextPage).toBe(id !== undatedB);
      after = page.pageInfo.endCursor;
    }
  },
);

test("fills the page with matching items in the assignee's scope", async ({ orm, seed }) => {
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  await seedItem(orm, { reference: "A", assigneeId: ben.id, date });
  await seedItem(orm, { reference: "B", assigneeId: sam.id, date, status: "done" });
  const c = await seedItem(orm, { reference: "C", assigneeId: sam.id, date });
  const d = await seedItem(orm, { reference: "D", assigneeId: sam.id, date });

  const page = await itemPort(orm).list(selfReader(orm, sam.id), {
    filter: [{ field: "status", equals: "planned" }],
    first: 2,
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([c, d]);
  expect(page.pageInfo.hasNextPage).toBe(false);
});

test.for([
  { name: "unfiltered items", args: {}, firstTitle: "A" },
  {
    name: "matching items in date order",
    args: {
      filter: [{ field: "status", equals: "planned" }],
      order: { field: "date", direction: "ASC" },
    },
    firstTitle: "I-0",
  },
] as const)(
  "listing one or one hundred $name takes one query",
  async ({ args, firstTitle }, { orm }) => {
    await manyItems(orm);
    await seedItem(orm, { reference: "A", date, status: "done" });
    const counter = queryCounter(orm);
    const port = itemPort(counter.orm);
    const reader = allReader(counter.orm);

    const one = await counter.count(() => port.list(reader, { ...args, first: 1 }));
    const hundred = await counter.count(() => port.list(reader, { ...args, first: 100 }));

    expect(one.result.edges.map(({ node }) => node.title)).toEqual([firstTitle]);
    expect(hundred.result.edges).toHaveLength(100);
    expect(one.queries).toBe(1);
    expect(hundred.queries).toBe(one.queries);
  },
);

test("reading one item and one hundred items by id takes the same number of queries", async ({
  orm,
}) => {
  const ids = await manyItems(orm);
  const counter = queryCounter(orm);
  const port = itemPort(counter.orm);
  const reader = allReader(counter.orm);

  const one = await counter.count(() => port.read(reader, ids.slice(0, 1)));
  const hundred = await counter.count(() => port.read(reader, ids.slice(0, 100)));

  expect(one.result.size).toBe(1);
  expect(hundred.result.size).toBe(100);
  expect(one.queries).toBeGreaterThan(0);
  expect(hundred.queries).toBe(one.queries);
});

test("reading one item's history and one hundred items' histories takes the same three queries", async ({
  orm,
  seed,
}) => {
  const sam = await seed.employee();
  const ids = (await manyItems(orm)).slice(0, 100);
  await appendItemHistory(orm, ids, { field: "status", oldValue: "planned", newValue: "active" });
  const counter = queryCounter(orm);
  const reader = createRecordHistoryReaderService(counter.orm, {
    "acme.example.Item": itemRecordType(counter.orm),
  });
  const ctx = selfReader(counter.orm, sam.id);

  const one = await counter.count(() =>
    reader.readHistories(ctx, "acme.example.Item", ids.slice(0, 1), { first: 1 }),
  );
  const hundred = await counter.count(() =>
    reader.readHistories(ctx, "acme.example.Item", ids, { first: 1 }),
  );

  expect(one.result.size).toBe(1);
  expect(hundred.result.size).toBe(100);
  expect(one.queries).toBe(3);
  expect(hundred.queries).toBe(one.queries);
});

test("returns each readable item's own history page newest first", async ({ orm, seed }) => {
  const { sam, own, other, unassigned } = await assigneeItems(orm, seed);
  const first = await appendItemHistory(orm, [own, other, unassigned], {
    field: "status",
    oldValue: "planned",
    newValue: "active",
  });
  const next = await appendItemHistory(orm, [own, unassigned], {
    field: "status",
    oldValue: "active",
    newValue: "done",
  });
  const reader = createRecordHistoryReaderService(orm, {
    "acme.example.Item": itemRecordType(orm),
  });

  const pages = await reader.readHistories(
    selfReader(orm, sam),
    "acme.example.Item",
    [own, other, unassigned],
    { first: 2 },
  );

  expect(pages.has(other)).toBe(false);
  expect(pages.get(own)?.edges.map(({ node }) => node.id)).toEqual([next[0]!.id, first[0]!.id]);
  expect(pages.get(unassigned)?.edges.map(({ node }) => node.id)).toEqual([
    next[1]!.id,
    first[2]!.id,
  ]);
});

const date = "2026-12-04";
const readItems = { object: "acme.example.item", actions: ["read"] } as const;

const itemPort = (orm: Orm) => itemRecordType(orm).port!;

const readerOf = (orm: Orm, employeeId: string | null, scope: "self" | "all") =>
  signedIn(orm, {
    employeeId,
    grants: [{ ...readItems, key: `acme.example.item.read.${scope}`, scope }],
  });
const selfReader = (orm: Orm, employeeId: string) => readerOf(orm, employeeId, "self");
const allReader = (orm: Orm) => readerOf(orm, null, "all");

async function assigneeItems(orm: Orm, seed: TestSeed) {
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  const own = await seedItem(orm, { reference: "I-1", assigneeId: sam.id, date });
  const other = await seedItem(orm, { reference: "I-2", assigneeId: ben.id, date });
  const unassigned = await seedItem(orm, { reference: "I-3", date });
  return { sam: sam.id, own, other, unassigned };
}

const manyItems = (orm: Orm) =>
  Promise.all(
    Array.from({ length: 101 }, (_, index) => seedItem(orm, { reference: `I-${index}`, date })),
  );

const appendItemHistory = (orm: Orm, ids: readonly string[], change: FieldChange) =>
  testTransactor(orm)((tx) =>
    recordsHandle(orm)
      .trusted(tx)
      .appendHistory(SYSTEM, {
        recordType: "acme.example.Item",
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: ids.map((recordId) => ({ recordId, changes: [change] })),
      }),
  );
