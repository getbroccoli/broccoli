import type { Orm } from "@broccoli/sdk/db";
import { queryCounter } from "@broccoli/sdk/testing";

import { jobRecordType, expect, seedJob, signedIn, test, type TestSeed } from "#test/support";

test("returns the caller's own jobs and jobs with no driver", async ({ orm, seed }) => {
  const { sam, own, unassigned } = await driverJobs(orm, seed);

  const page = await jobRecordType(orm).port!.list(selfReader(orm, sam), {});

  expect(page.edges.map(({ node }) => node.id)).toEqual([own, unassigned]);
});

test("returns every job to a caller with a read grant on all jobs", async ({ orm, seed }) => {
  const { own, other, unassigned } = await driverJobs(orm, seed);

  const page = await jobRecordType(orm).port!.list(allReader(orm), {});

  expect(page.edges.map(({ node }) => node.id)).toEqual([own, other, unassigned]);
});

test("reads only visible jobs by id and returns their stored field values", async ({
  orm,
  seed,
}) => {
  const { sam, own, other, unassigned } = await driverJobs(orm, seed);

  const rows = await jobRecordType(orm).port!.read(selfReader(orm, sam), [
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
  const port = jobRecordType(orm).port!;
  const reader = allReader(orm);

  const first = await port.list(reader, { first: 1 });
  const second = await port.list(reader, { first: 2, after: first.pageInfo.endCursor });

  expect(first.edges.map(({ node }) => node.id)).toEqual([firstId]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  expect(second.edges.map(({ node }) => node.id)).toEqual([secondId, last]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

test("applies the caller's scope before limiting the page and checking for another", async ({
  orm,
  seed,
}) => {
  const sam = await seed.employee({ firstName: "Sam" });
  const ben = await seed.employee({ firstName: "Ben" });
  await seedJob(orm, { reference: "A", driverId: ben.id, date });
  await seedJob(orm, { reference: "B", driverId: ben.id, date });
  const own = await seedJob(orm, { reference: "C", driverId: sam.id, date });
  await seedJob(orm, { reference: "D", driverId: ben.id, date });

  const page = await jobRecordType(orm).port!.list(selfReader(orm, sam.id), { first: 1 });

  expect(page.edges.map(({ node }) => node.id)).toEqual([own]);
  expect(page.pageInfo.hasNextPage).toBe(false);
});

test("listing one job and one hundred jobs takes the same number of queries", async ({ orm }) => {
  await manyJobs(orm);
  const counter = queryCounter(orm);
  const port = jobRecordType(counter.orm).port!;
  const reader = allReader(counter.orm);

  const one = await counter.count(() => port.list(reader, { first: 1 }));
  const hundred = await counter.count(() => port.list(reader, { first: 100 }));

  expect(one.result.edges).toHaveLength(1);
  expect(hundred.result.edges).toHaveLength(100);
  expect(one.queries).toBe(1);
  expect(hundred.queries).toBe(one.queries);
});

test("reading one job and one hundred jobs by id takes the same number of queries", async ({
  orm,
}) => {
  const ids = await manyJobs(orm);
  const counter = queryCounter(orm);
  const port = jobRecordType(counter.orm).port!;
  const reader = allReader(counter.orm);

  const one = await counter.count(() => port.read(reader, ids.slice(0, 1)));
  const hundred = await counter.count(() => port.read(reader, ids.slice(0, 100)));

  expect(one.result.size).toBe(1);
  expect(hundred.result.size).toBe(100);
  expect(one.queries).toBeGreaterThan(0);
  expect(hundred.queries).toBe(one.queries);
});

const date = "2026-12-04";
const readJobs = { object: "acme.fleet.job", actions: ["read"] } as const;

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
