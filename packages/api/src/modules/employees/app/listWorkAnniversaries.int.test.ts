import { employeeServices, expect, OWNER, READ_SELF, signedIn, test } from "#test/support";

const FORTNIGHT = { from: "2026-11-27", until: "2026-12-10" };

test("lists first days and work anniversaries by date, then name", async ({ orm, seed }) => {
  const { listWorkAnniversaries } = employeeServices(orm);
  await seed.employee({ firstName: "Ben", lastName: "Ash", startDate: "2023-11-29" });
  await seed.employee({ firstName: "Ada", lastName: "West", startDate: "2026-11-29" });
  await seed.employee({ firstName: "Zoe", lastName: "West", startDate: "2026-11-27" });
  await seed.employee({ firstName: "Eve", lastName: "Last", startDate: "2025-12-10" });
  // The day before the first, the day after the last, not started yet, and no start date.
  await seed.employee({ firstName: "Too", lastName: "Early", startDate: "2023-11-26" });
  await seed.employee({ firstName: "Too", lastName: "Late", startDate: "2023-12-11" });
  await seed.employee({ firstName: "Next", lastName: "Year", startDate: "2027-12-01" });
  await seed.employee({ firstName: "No", lastName: "Date", startDate: null });

  const { edges } = await listWorkAnniversaries(OWNER, FORTNIGHT);

  expect(edges.map(({ node }) => [node.date, node.employee.firstName, node.years])).toEqual([
    ["2026-11-27", "Zoe", 0],
    ["2026-11-29", "Ada", 0],
    ["2026-11-29", "Ben", 3],
    ["2026-12-10", "Eve", 1],
  ]);
});

test("pages through people with the same date and name", async ({ orm, seed }) => {
  const { listWorkAnniversaries } = employeeServices(orm);
  const sam = { firstName: "Sam", lastName: "Lee", startDate: "2020-12-01" };
  const ids = [(await seed.employee(sam)).id, (await seed.employee(sam)).id].sort();

  const first = await listWorkAnniversaries(OWNER, { ...FORTNIGHT, first: 1 });
  const second = await listWorkAnniversaries(OWNER, {
    ...FORTNIGHT,
    first: 1,
    after: first.pageInfo.endCursor,
  });

  expect(first.pageInfo.hasNextPage).toBe(true);
  expect(second.pageInfo.hasNextPage).toBe(false);
  expect([...first.edges, ...second.edges].map(({ node }) => node.employee.id)).toEqual(ids);
});

test("lists only people the caller may read", async ({ orm, seed }) => {
  const { listWorkAnniversaries } = employeeServices(orm);
  const self = await seed.employee({ startDate: "2020-12-01" });
  await seed.employee({ startDate: "2021-12-01" });
  const caller = signedIn(orm, { employeeId: self.id, grants: [READ_SELF] });

  const { edges } = await listWorkAnniversaries(caller, FORTNIGHT);

  expect(edges.map(({ node }) => node.employee.id)).toEqual([self.id]);
});

test("refuses a range that ends before it starts or is longer than 62 days", async ({ orm }) => {
  const { listWorkAnniversaries } = employeeServices(orm);
  const refusal = (code: string) => ({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "until", code }],
  });

  await expect(
    listWorkAnniversaries(OWNER, { from: "2026-11-27", until: "2026-11-26" }),
  ).rejects.toMatchObject(refusal("before_from"));
  await expect(
    listWorkAnniversaries(OWNER, { from: "2026-11-27", until: "2027-01-28" }),
  ).rejects.toMatchObject(refusal("too_long"));
});
