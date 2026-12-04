import type { Orm } from "@broccoli/sdk/db";
import type { FieldChange } from "@broccoli/sdk/records";
import { queryCounter } from "@broccoli/sdk/testing";

import {
  createRecordHistoryReaderService,
  employeesHandle,
  jobRecordType,
  recordsHandle,
  SYSTEM,
  testTransactor,
  expect,
  seedJob,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

test("returns the caller's own jobs and jobs with no driver", async ({ orm, seed }) => {
  const { sam, own, unassigned } = await driverJobs(orm, seed);

  const page = await jobPort(orm).list(selfReader(orm, sam), {});

  expect(page.edges.map(({ node }) => node.id)).toEqual([own, unassigned]);
});

test("returns every job to a caller with a read grant on all jobs", async ({ orm, seed }) => {
  const { own, other, unassigned } = await driverJobs(orm, seed);

  const page = await jobPort(orm).list(allReader(orm), {});

  expect(page.edges.map(({ node }) => node.id)).toEqual([own, other, unassigned]);
});

test("reads stored field values only for visible jobs", async ({ orm, seed }) => {
  const { sam, own, other, unassigned } = await driverJobs(orm, seed);

  const rows = await jobPort(orm).read(selfReader(orm, sam), [
    other,
    own,
    unassigned,
    "00000000-0000-4000-8000-000000000001",
  ]);

  expect(new Set(rows.keys())).toEqual(new Set([own, unassigned]));
  expect(rows.get(own)).toEqual({
    id: own,
    title: "J-1",
    values: {
      reference: "J-1",
      truck: null,
      driver: sam,
      dispatcher: null,
      date,
      status: "planned",
    },
  });
});

test("continues by title then id when a page ends between identical titles", async ({ orm }) => {
  const last = await seedJob(orm, { reference: "Z", date });
  const a = await seedJob(orm, { reference: "A", date });
  const b = await seedJob(orm, { reference: "A", date });
  const [firstId, secondId] = [a, b].sort();
  const port = jobPort(orm);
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
    jobPort(orm).list(allReader(orm), { after, order }),
  ).rejects.toMatchObject({
    name: "ApplicationError",
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "after", code: "invalid" }],
  });
});

test("applies scope before the page limit and next-page check", async ({ orm, seed }) => {
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  await seedJob(orm, { reference: "A", driverId: ben.id, date });
  await seedJob(orm, { reference: "B", driverId: ben.id, date });
  const own = await seedJob(orm, { reference: "C", driverId: sam.id, date });
  await seedJob(orm, { reference: "D", driverId: ben.id, date });

  const page = await jobPort(orm).list(selfReader(orm, sam.id), { first: 1 });

  expect(page.edges.map(({ node }) => node.id)).toEqual([own]);
  expect(page.pageInfo.hasNextPage).toBe(false);
});

test.for([
  ["status equality", { field: "status", equals: "driving" }, ["West-2"]],
  ["status membership", { field: "status", in: ["planned", "done"] }, ["East-1", "East-3"]],
  ["empty dates", { field: "date", isEmpty: true }, ["East-3"]],
  ["nonempty dates", { field: "date", isEmpty: false }, ["East-1", "West-2"]],
  ["a case-insensitive substring", { field: "reference", contains: "AsT-" }, ["East-1", "East-3"]],
  ["an empty membership list", { field: "status", in: [] }, []],
] as const)("filters jobs by %s", async ([, condition, expected], { orm }) => {
  await seedJob(orm, { reference: "East-1", date, status: "planned" });
  await seedJob(orm, { reference: "West-2", date, status: "driving" });
  await seedJob(orm, { reference: "East-3", date: null, status: "done" });

  const page = await jobPort(orm).list(allReader(orm), { filter: [condition] });

  expect(page.edges.map(({ node }) => node.title)).toEqual(expected);
});

test("includes both bounds when filtering jobs by date", async ({ orm }) => {
  for (const day of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]) {
    await seedJob(orm, { reference: day, date: day });
  }
  const page = await jobPort(orm).list(allReader(orm), {
    filter: [{ field: "date", from: "2026-12-02", to: "2026-12-03" }],
  });

  expect(page.edges.map(({ node }) => node.title)).toEqual(["2026-12-02", "2026-12-03"]);
});

test.for(["%", "_", "\\"])("matches %s literally in a reference", async (character, { orm }) => {
  const match = await seedJob(orm, { reference: `A${character}B`, date });
  await seedJob(orm, { reference: "AxB", date });
  await seedJob(orm, { reference: "AB", date });

  const page = await jobPort(orm).list(allReader(orm), {
    filter: [{ field: "reference", contains: character }],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});

test("searches job titles by case-insensitive literal substring", async ({ orm }) => {
  const match = await seedJob(orm, { reference: "Depot A%_\\B", date });
  await seedJob(orm, { reference: "Depot Ax_\\B", date });
  await seedJob(orm, { reference: "Depot A%x\\B", date });

  const page = await jobPort(orm).list(allReader(orm), { titleContains: "a%_\\b" });

  expect(page.edges.map(({ node }) => node.id)).toEqual([match]);
});

test.for(["ASC", "DESC"] as const)(
  "pages by date %s, then reference and id, with undated jobs last",
  async (direction, { orm }) => {
    const later = await seedJob(orm, { reference: "C", date: "2026-12-05" });
    const b = await seedJob(orm, { reference: "B", date });
    const a1 = await seedJob(orm, { reference: "A", date });
    const a2 = await seedJob(orm, { reference: "A", date });
    const undatedA = await seedJob(orm, { reference: "A", date: null });
    const undatedB = await seedJob(orm, { reference: "B", date: null });
    const tied = [...[a1, a2].sort(), b];
    const dated = direction === "ASC" ? [...tied, later] : [later, ...tied];
    const expected = [...dated, undatedA, undatedB];
    const port = jobPort(orm);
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

test("fills the page with matching jobs in the driver's scope", async ({ orm, seed }) => {
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  await seedJob(orm, { reference: "A", driverId: ben.id, date });
  await seedJob(orm, { reference: "B", driverId: sam.id, date, status: "done" });
  const c = await seedJob(orm, { reference: "C", driverId: sam.id, date });
  const d = await seedJob(orm, { reference: "D", driverId: sam.id, date });

  const page = await jobPort(orm).list(selfReader(orm, sam.id), {
    filter: [{ field: "status", equals: "planned" }],
    first: 2,
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([c, d]);
  expect(page.pageInfo.hasNextPage).toBe(false);
});

test.for([
  { name: "unfiltered jobs", args: {}, firstTitle: "A" },
  {
    name: "matching jobs in date order",
    args: {
      filter: [{ field: "status", equals: "planned" }],
      order: { field: "date", direction: "ASC" },
    },
    firstTitle: "J-0",
  },
] as const)(
  "listing one or one hundred $name takes one query",
  async ({ args, firstTitle }, { orm }) => {
    await manyJobs(orm);
    await seedJob(orm, { reference: "A", date, status: "done" });
    const counter = queryCounter(orm);
    const port = jobPort(counter.orm);
    const reader = allReader(counter.orm);

    const one = await counter.count(() => port.list(reader, { ...args, first: 1 }));
    const hundred = await counter.count(() => port.list(reader, { ...args, first: 100 }));

    expect(one.result.edges.map(({ node }) => node.title)).toEqual([firstTitle]);
    expect(hundred.result.edges).toHaveLength(100);
    expect(one.queries).toBe(1);
    expect(hundred.queries).toBe(one.queries);
  },
);

test("reading one job and one hundred jobs by id takes the same number of queries", async ({
  orm,
}) => {
  const ids = await manyJobs(orm);
  const counter = queryCounter(orm);
  const port = jobPort(counter.orm);
  const reader = allReader(counter.orm);

  const one = await counter.count(() => port.read(reader, ids.slice(0, 1)));
  const hundred = await counter.count(() => port.read(reader, ids.slice(0, 100)));

  expect(one.result.size).toBe(1);
  expect(hundred.result.size).toBe(100);
  expect(one.queries).toBeGreaterThan(0);
  expect(hundred.queries).toBe(one.queries);
});

test("reading one job's history and one hundred jobs' histories takes the same three queries", async ({
  orm,
  seed,
}) => {
  const sam = await seed.employee();
  const ids = (await manyJobs(orm)).slice(0, 100);
  await appendJobHistory(orm, ids, { field: "status", oldValue: "planned", newValue: "driving" });
  const counter = queryCounter(orm);
  const reader = createRecordHistoryReaderService(counter.orm, {
    "acme.fleet.Job": jobRecordType(counter.orm, employeesHandle(counter.orm)),
  });
  const ctx = selfReader(counter.orm, sam.id);

  const one = await counter.count(() =>
    reader.readHistories(ctx, "acme.fleet.Job", ids.slice(0, 1), { first: 1 }),
  );
  const hundred = await counter.count(() =>
    reader.readHistories(ctx, "acme.fleet.Job", ids, { first: 1 }),
  );

  expect(one.result.size).toBe(1);
  expect(hundred.result.size).toBe(100);
  expect(one.queries).toBe(3);
  expect(hundred.queries).toBe(one.queries);
});

test("returns each readable job's own history page newest first", async ({ orm, seed }) => {
  const { sam, own, other, unassigned } = await driverJobs(orm, seed);
  const first = await appendJobHistory(orm, [own, other, unassigned], {
    field: "status",
    oldValue: "planned",
    newValue: "driving",
  });
  const next = await appendJobHistory(orm, [own, unassigned], {
    field: "status",
    oldValue: "driving",
    newValue: "done",
  });
  const reader = createRecordHistoryReaderService(orm, {
    "acme.fleet.Job": jobRecordType(orm, employeesHandle(orm)),
  });

  const pages = await reader.readHistories(
    selfReader(orm, sam),
    "acme.fleet.Job",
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
const readJobs = { object: "acme.fleet.job", actions: ["read"] } as const;

function jobPort(orm: Orm) {
  return jobRecordType(orm, employeesHandle(orm)).port!;
}

function selfReader(orm: Orm, employeeId: string) {
  return signedIn(orm, {
    employeeId,
    grants: [{ ...readJobs, key: "acme.fleet.job.read.self", scope: "self" }],
  });
}

function allReader(orm: Orm) {
  return signedIn(orm, {
    employeeId: null,
    grants: [{ ...readJobs, key: "acme.fleet.job.read.all", scope: "all" }],
  });
}

async function driverJobs(orm: Orm, seed: TestSeed) {
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  const own = await seedJob(orm, { reference: "J-1", driverId: sam.id, date });
  const other = await seedJob(orm, { reference: "J-2", driverId: ben.id, date });
  const unassigned = await seedJob(orm, { reference: "J-3", date });
  return { sam: sam.id, own, other, unassigned };
}

async function manyJobs(orm: Orm) {
  const ids: string[] = [];
  for (let i = 0; i < 101; i++) ids.push(await seedJob(orm, { reference: `J-${i}`, date }));
  return ids;
}

function appendJobHistory(orm: Orm, ids: readonly string[], change: FieldChange) {
  return testTransactor(orm)((tx) =>
    recordsHandle(orm)
      .trusted(tx)
      .appendHistory(SYSTEM, {
        recordType: "acme.fleet.Job",
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: ids.map((recordId) => ({ recordId, changes: [change] })),
      }),
  );
}
