import { eq, sql } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import {
  calendarDate,
  EMPLOYEE,
  employeeServices,
  employeesHandle,
  expect,
  expectBlockedBy,
  OWNER,
  seedEmploymentEnd,
  signedIn,
  termsService,
  test,
} from "#test/support";

import { employeeRepository, employments } from "../db";

test("reads only the requested employees the caller may read", async ({ orm, seed }) => {
  const caller = await seed.employee();
  const report = await seed.employee();
  const other = await seed.employee();
  await seed.manager(report.id, caller.id);

  const found = await employeesHandle(orm).read(callerWithReports(orm, caller.id), [
    other.id,
    MISSING_ID,
    "not-an-id",
    report.id,
    caller.id,
  ]);

  expect(found).toEqual(
    new Map([
      [caller.id, caller],
      [report.id, report],
    ]),
  );
});

test("pages through readable employees even when other names sort before and after them", async ({
  orm,
  seed,
}) => {
  await seed.employee({ firstName: "Ada" });
  const caller = await seed.employee({ firstName: "Bea" });
  const report = await seed.employee({ firstName: "Mia" });
  await seed.employee({ firstName: "Zoe" });
  await seed.manager(report.id, caller.id);
  const employees = employeesHandle(orm);
  const ctx = callerWithReports(orm, caller.id);

  const first = await employees.list(ctx, { first: 1 });
  const last = await employees.list(ctx, { first: 1, after: first.pageInfo.endCursor });

  expect(first.edges.map(({ node }) => node)).toEqual([caller]);
  expect(first.pageInfo).toEqual({ hasNextPage: true, endCursor: first.edges[0]!.cursor });
  expect(last.edges.map(({ node }) => node)).toEqual([report]);
  expect(last.pageInfo).toEqual({ hasNextPage: false, endCursor: last.edges[0]!.cursor });
});

test("trusted reads see out-of-scope employees and employees inserted in the caller's transaction", async ({
  orm,
  seed,
  transact,
}) => {
  const caller = await seed.employee();
  const other = await seed.employee();
  const employees = employeesHandle(orm);
  expect(await employees.read(callerWithReports(orm, caller.id), [other.id])).toEqual(new Map());

  await transact(async (tx) => {
    const inserted = await employeeRepository(tx).insert({
      firstName: "Lee",
      lastName: "West",
      email: "lee@example.com",
      jobTitle: null,
      startDate: null,
      locationId: null,
      avatarFileId: null,
    });

    const found = await employees.trusted(tx).read([other.id, inserted.id]);

    expect(found).toEqual(
      new Map([
        [other.id, other],
        [inserted.id, inserted],
      ]),
    );
  });
});

test("lists only the employees whose name contains the search", async ({ orm, seed }) => {
  const aisha = await seed.employee({ firstName: "Aisha", lastName: "Khan" });
  await seed.employee({ firstName: "Ben", lastName: "Okafor" });
  const caller = signedIn(orm, { employeeId: aisha.id, profiles: ["OWNER"] });

  const page = await employeesHandle(orm).list(caller, { search: "aish" });

  expect(page.edges.map(({ node }) => node)).toEqual([aisha]);
});

test("locks existing employees in id order", async ({ orm, seed, transact }) => {
  const ids = (await seed.employees(3)).map(({ id }) => id).sort();
  const employees = employeesHandle(orm);

  const locked = await transact((tx) =>
    employees.trusted(tx).lock([...ids.toReversed(), MISSING_ID]),
  );

  expect(locked).toEqual(ids);
});

test("a second transaction waits for the first to release an employee lock", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee();
  const employees = employeesHandle(orm);
  const ready = Promise.withResolvers<void>();

  const holding = transact(async (tx) => {
    await employees.trusted(tx).lock([employee.id]);
    const pid = await backendPid(tx);
    ready.resolve();
    await expectBlockedBy(orm, pid);
  });
  const locking = ready.promise.then(() =>
    transact((tx) => employees.trusted(tx).lock([employee.id])),
  );

  const [, locked] = await Promise.all([holding, locking]);
  expect(locked).toEqual([employee.id]);
});

test("holding employee writes allows a concurrent read and delays an update until commit", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee();
  const employees = employeesHandle(orm);
  const readyToUpdate = Promise.withResolvers<void>();

  const holding = transact(async (tx) => {
    await employees.trusted(tx).holdWrites();
    const found = await transact(async (reader) => {
      await ormOf(reader).execute(sql`set local lock_timeout = '2s'`);
      return employees.trusted(reader).read([employee.id]);
    });
    expect(found).toEqual(new Map([[employee.id, employee]]));
    const pid = await backendPid(tx);
    readyToUpdate.resolve();
    await expectBlockedBy(orm, pid);
  });
  const updating = readyToUpdate.promise.then(() =>
    employeeServices(orm).updateEmployee(OWNER, { id: employee.id, jobTitle: "Lead" }),
  );

  const [, updated] = await Promise.all([holding, updating]);
  expect(updated.employee).toMatchObject({ id: employee.id, jobTitle: "Lead" });
});

test("terms without members map to an empty list and missing terms are left out", async ({
  orm,
  seed,
  transact,
}) => {
  const empty = await seed.terms();
  const employees = employeesHandle(orm);

  const members = await transact((tx) =>
    employees.trusted(tx).readTermsMemberIds([MISSING_ID, empty]),
  );

  expect(members).toEqual(new Map([[empty, []]]));
});

test("setUpTerms refuses a caller without setup access", async ({ orm, transact }) => {
  const employees = employeesHandle(orm);

  await expect(
    transact((tx) =>
      employees.setUpTerms(EMPLOYEE, tx, {
        terms: [{ bankHolidayCalendar: "GB-SCT", workingWeek: "monday_to_thursday_8_hours" }],
        defaultBankHolidayCalendar: "GB-SCT",
        locationTerms: [],
      }),
    ),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("setUpTerms names each terms after its country and region", async ({ orm, transact }) => {
  await transact((tx) =>
    employeesHandle(orm).setUpTerms(OWNER, tx, {
      terms: [
        { bankHolidayCalendar: "GB-ENG", workingWeek: "monday_to_thursday_8_hours" },
        { bankHolidayCalendar: "DE-BY", workingWeek: "monday_to_thursday_8_hours" },
      ],
      defaultBankHolidayCalendar: "DE-BY",
      locationTerms: [],
    }),
  );

  const terms = await termsService(orm).listTerms(OWNER);

  expect(terms.map(({ name }) => name).toSorted()).toEqual([
    "England and Wales",
    "Germany – Bavaria",
  ]);
});

const MISSING_ID = "00000000-0000-4000-8000-000000000001";

function callerWithReports(orm: Orm, employeeId: string) {
  return signedIn(orm, {
    employeeId,
    grants: [
      { key: "employee.read.self", object: "employee", actions: ["read"], scope: "self" },
      { key: "employee.read.reports", object: "employee", actions: ["read"], scope: "all_reports" },
    ],
  });
}

async function backendPid(tx: Tx) {
  const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
  return rows[0]!.pid;
}

test("reads the requested locations to a caller who reads people", async ({ orm, seed }) => {
  const london = await seed.location("London office");
  await seed.location("Leeds");

  const found = await employeesHandle(orm).readLocations(EMPLOYEE, [london.id, "not-an-id"]);

  expect(found).toEqual(new Map([[london.id, london]]));
});

test("reads no location to a caller who reads no people", async ({ orm, seed }) => {
  const london = await seed.location("London office");
  const nobody = signedIn(orm, { employeeId: null, grants: [] });

  expect(await employeesHandle(orm).readLocations(nobody, [london.id])).toEqual(new Map());
});

test("reads the leaving day, past or future, of employees whose latest employment ends", async ({
  orm,
  seed,
}) => {
  const left = await seed.employee({ startDate: "2020-01-01" });
  const leaving = await seed.employee({ startDate: "2020-01-01" });
  const staying = await seed.employee({ startDate: "2020-01-01" });
  await seedEmploymentEnd(orm, left.id, "2026-01-31");
  await seedEmploymentEnd(orm, leaving.id, "2099-12-31");

  const found = await employeesHandle(orm).readLeavingDates(OWNER, [
    left.id,
    leaving.id,
    staying.id,
  ]);

  expect(found).toEqual(
    new Map([
      [left.id, "2026-01-31"],
      [leaving.id, "2099-12-31"],
    ]),
  );
});

test("a rehire whose later employment is open is not leaving", async ({ orm, seed }) => {
  const rehired = await seed.employee({ startDate: "2020-01-01" });
  await seedEmploymentEnd(orm, rehired.id, "2021-12-31");
  await orm
    .insert(employments)
    .values({ employeeId: rehired.id, startDate: calendarDate("2023-01-01") });

  expect(await employeesHandle(orm).readLeavingDates(OWNER, [rehired.id])).toEqual(new Map());
});

test("an employee with no employment is not leaving", async ({ orm, seed }) => {
  const unemployed = await seed.employee();
  await orm.delete(employments).where(eq(employments.employeeId, unemployed.id));

  expect(await employeesHandle(orm).readLeavingDates(OWNER, [unemployed.id])).toEqual(new Map());
});

test("leaves out leaving employees the caller may not read", async ({ orm, seed }) => {
  const caller = await seed.employee();
  const other = await seed.employee({ startDate: "2020-01-01" });
  await seedEmploymentEnd(orm, other.id, "2026-01-31");

  const found = await employeesHandle(orm).readLeavingDates(callerWithReports(orm, caller.id), [
    other.id,
  ]);

  expect(found).toEqual(new Map());
});

test("leaves out ids that are not ids", async ({ orm }) => {
  expect(await employeesHandle(orm).readLeavingDates(OWNER, ["not-an-id"])).toEqual(new Map());
});
