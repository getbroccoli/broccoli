import type { Orm } from "@getbroccoli/sdk/db";
import type { Employees, TrustedEmployees } from "@getbroccoli/sdk/employees";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { queryCounter } from "@getbroccoli/sdk/testing";

import {
  calendarDate,
  employeesHandle,
  expect,
  signedIn,
  test,
  testTransactor,
  type TestSeed,
} from "#test/support";

test("checked reads use the same query count for one employee and a hundred", async ({
  orm,
  seed,
}) => {
  const people = await seed.employees(100);
  const ids = people.map(({ id }) => id);
  const { checked } = countEmployeeQueries(orm);

  const one = await checked((employees, ctx) => employees.read(ctx, ids.slice(0, 1)));
  const hundred = await checked((employees, ctx) => employees.read(ctx, ids));

  expectSameQueryCount(one.queries, hundred.queries);
  expect(one.result).toEqual(new Map([[ids[0], people[0]]]));
  expect(hundred.result).toEqual(new Map(people.map((person) => [person.id, person])));
});

test("trusted reads use the same query count for one employee and a hundred", async ({
  orm,
  seed,
}) => {
  const people = await seed.employees(100);
  const ids = people.map(({ id }) => id);
  const { trusted } = countEmployeeQueries(orm);

  const one = await trusted((employees) => employees.read(ids.slice(0, 1)));
  const hundred = await trusted((employees) => employees.read(ids));

  expectSameQueryCount(one.queries, hundred.queries);
  expect(one.result).toEqual(new Map([[ids[0], people[0]]]));
  expect(hundred.result).toEqual(new Map(people.map((person) => [person.id, person])));
});

test("reading employment periods uses the same query count for one employee and a hundred", async ({
  orm,
  seed,
}) => {
  const ids = (await seed.employees(100)).map(({ id }) => id);
  const { trusted } = countEmployeeQueries(orm);

  const one = await trusted((employees) => employees.readEmploymentPeriods(ids.slice(0, 1)));
  const hundred = await trusted((employees) => employees.readEmploymentPeriods(ids));

  expectSameQueryCount(one.queries, hundred.queries);
  const openEmployment = [{ startDate: null, endDate: null }];
  expect(one.result.size).toBe(1);
  expect(one.result.get(ids[0]!)).toMatchObject(openEmployment);
  expect(hundred.result.size).toBe(100);
  expect(hundred.result.get(ids[99]!)).toMatchObject(openEmployment);
});

test("reading terms memberships uses the same query count for one employee and a hundred", async ({
  orm,
  seed,
}) => {
  const ids = (await seed.employees(100)).map(({ id }) => id);
  const termsId = await seed.defaultTermsId();
  const { trusted } = countEmployeeQueries(orm);

  const one = await trusted((employees) => employees.readTermsMemberships(ids.slice(0, 1)));
  const hundred = await trusted((employees) => employees.readTermsMemberships(ids));

  expectSameQueryCount(one.queries, hundred.queries);
  const membership = [{ termsId, startDate: null, endDate: null }];
  expect(one.result).toEqual(new Map([[ids[0], membership]]));
  expect(hundred.result).toEqual(new Map(ids.map((id) => [id, membership])));
});

test("reading member ids uses the same query count for one set of terms and a hundred", async ({
  orm,
  seed,
}) => {
  const ids = (await seed.employees(100)).map(({ id }) => id);
  const termsIds = await assignDistinctTerms(seed, ids);
  const { trusted } = countEmployeeQueries(orm);

  const one = await trusted((employees) => employees.readTermsMemberIds(termsIds.slice(0, 1)));
  const hundred = await trusted((employees) => employees.readTermsMemberIds(termsIds));

  expectSameQueryCount(one.queries, hundred.queries);
  expect(one.result).toEqual(new Map([[termsIds[0], [ids[0]]]]));
  expect(hundred.result).toEqual(new Map(termsIds.map((termsId, i) => [termsId, [ids[i]]])));
});

test("reading working weeks uses the same query count for one employee and a hundred on distinct terms", async ({
  orm,
  seed,
}) => {
  const ids = (await seed.employees(100)).map(({ id }) => id);
  await assignDistinctTerms(seed, ids);
  const span = { from: calendarDate("2026-08-01"), until: calendarDate("2026-08-31") };
  const { trusted } = countEmployeeQueries(orm);

  const one = await trusted((employees) =>
    employees.readWorkingWeeks({ employeeIds: ids.slice(0, 1), ...span }),
  );
  const hundred = await trusted((employees) =>
    employees.readWorkingWeeks({ employeeIds: ids, ...span }),
  );

  expectSameQueryCount(one.queries, hundred.queries);
  const standardWeek = [
    {
      startDate: span.from,
      minutes: [450, 450, 450, 450, 450, 0, 0],
      bankHolidayCalendar: "england_and_wales",
    },
  ];
  expect(one.result).toEqual(new Map([[ids[0], standardWeek]]));
  expect(hundred.result.size).toBe(100);
  expect(hundred.result.get(ids[0]!)).toEqual(standardWeek);
});

test("locking uses the same query count for one employee and a hundred", async ({ orm, seed }) => {
  const ids = (await seed.employees(100)).map(({ id }) => id);
  const { trusted } = countEmployeeQueries(orm);

  const one = await trusted((employees) => employees.lock(ids.slice(0, 1)));
  const hundred = await trusted((employees) => employees.lock(ids));

  expectSameQueryCount(one.queries, hundred.queries);
  expect(one.result).toEqual(ids.slice(0, 1));
  expect(hundred.result).toEqual(ids.toSorted());
});

test("listing uses the same query count for a page of one employee and a page of a hundred", async ({
  orm,
  seed,
}) => {
  const people = await seed.employees(100);
  const { checked } = countEmployeeQueries(orm);

  const one = await checked((employees, ctx) => employees.list(ctx, { first: 1 }));
  const hundred = await checked((employees, ctx) => employees.list(ctx, { first: 100 }));

  expectSameQueryCount(one.queries, hundred.queries);
  expect(one.result.edges).toHaveLength(1);
  expect(one.result.edges[0]).toEqual(hundred.result.edges[0]);
  expect(hundred.result.edges).toHaveLength(100);
  expect(new Set(hundred.result.edges.map(({ node }) => node))).toEqual(new Set(people));
});

function countEmployeeQueries(orm: Orm) {
  const counter = queryCounter(orm);
  const employees = employeesHandle(counter.orm);
  const transact = testTransactor(counter.orm);
  return {
    checked: <T>(run: (employees: Employees, ctx: SecurityContext) => Promise<T>) => {
      const ctx = signedIn(counter.orm, { employeeId: null, profiles: ["EMPLOYEE"] });
      return counter.count(() => run(employees, ctx));
    },
    trusted: <T>(run: (employees: TrustedEmployees) => Promise<T>) =>
      transact((tx) => counter.count(() => run(employees.trusted(tx)))),
  };
}

function expectSameQueryCount(one: number, hundred: number) {
  expect(one).toBeGreaterThan(0);
  expect(hundred).toBe(one);
}

async function assignDistinctTerms(seed: TestSeed, ids: string[]) {
  const termsIds = [await seed.defaultTermsId()];
  for (const employeeId of ids.slice(1)) {
    const termsId = await seed.terms();
    await seed.moveToTerms(employeeId, termsId);
    termsIds.push(termsId);
  }
  return termsIds;
}
