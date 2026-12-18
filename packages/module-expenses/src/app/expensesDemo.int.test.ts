import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";

import {
  createLogger,
  expect,
  expensesServices,
  financeEmployee,
  registeredProfiles,
  signedIn,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";

import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";
import { expensesDemo } from "./expensesDemo";

test("gives each person not-claimed expenses, including one rejected", async ({
  orm,
  seed,
  transact,
}) => {
  const services = expensesServices(orm);
  const people = await demoPeople(seed);
  await fill(services, transact, people);

  for (const person of people) {
    const ctx = asPerson(orm, person.id);
    const rows = (await services.expenses.listOwnExpenses(ctx, {})).edges.map(({ node }) => node);
    const claimable = rows.filter(
      ({ status }) => status === "not_claimed" || status === "rejected",
    );
    const rejected = rows.filter(({ status }) => status === "rejected");
    const taxi = rejected[0];

    expect(claimable.length).toBeGreaterThanOrEqual(3);
    expect(rejected.map(({ merchant, decisionComment }) => [merchant, decisionComment])).toEqual([
      ["Taxi", "No receipt"],
    ]);
    expect(taxi).toBeDefined();
    const files = await services.records.listAttachments(ctx, EXPENSE_RECORD_TYPE, [taxi!.id]);
    expect(files.get(taxi!.id)?.map(({ name, mimeType }) => [name, mimeType])).toEqual([
      ["taxi.png", "image/png"],
    ]);
  }
});

test("fills a claim in every status, a split hotel receipt and a long journey", async ({
  orm,
  seed,
  transact,
}) => {
  const services = expensesServices(orm);
  const people = await demoPeople(seed);
  await fill(services, transact, people);
  const finance = await financeEmployee(orm, seed);
  const claims = await services.claims.listClaims(finance.ctx, {});
  const ctx = asPerson(orm, people[0]!.id);
  const rows = (await services.expenses.listOwnExpenses(ctx, {})).edges.map(({ node }) => node);
  const hotel = rows.find(({ merchant }) => merchant === "Premier Inn");
  const journey = rows.find(({ kind }) => kind === "mileage");

  expect(new Set(claims.edges.map(({ node }) => node.status))).toEqual(
    new Set(["submitted", "withdrawn", "to_pay", "closed", "paid"]),
  );
  expect(hotel?.lines.map(({ description, amount }) => [description, amount.minor])).toEqual([
    ["Room", 8900n],
    ["Breakfast", 1250n],
  ]);
  const files = await services.records.listAttachments(ctx, EXPENSE_RECORD_TYPE, [hotel!.id]);
  expect(files.get(hotel!.id)?.map(({ name, mimeType }) => [name, mimeType])).toEqual([
    ["premier-inn.png", "image/png"],
  ]);
  expect(Number(journey?.mileage?.miles)).toBeGreaterThan(10000);
});

test("puts the long journey on the person who can sign in", async ({ orm, seed, transact }) => {
  const services = expensesServices(orm);
  const people = await demoPeople(seed);
  const owner = { ...people[2]!, userId: "user-owner" };
  await fill(services, transact, [people[0]!, people[1]!, owner, people[3]!, people[4]!]);

  const ownerRows = await ownExpenses(services, orm, owner.id);
  const otherRows = await ownExpenses(services, orm, people[0]!.id);

  expect(Number(ownerRows.find(({ kind }) => kind === "mileage")?.mileage?.miles)).toBeGreaterThan(
    10000,
  );
  expect(otherRows.some(({ kind }) => kind === "mileage")).toBe(false);
});

type Services = ReturnType<typeof expensesServices>;

async function demoPeople(seed: TestSeed): Promise<Employee[]> {
  return Promise.all(
    ["Avery", "Blair", "Casey", "Drew", "Ellis"].map((firstName) =>
      seed.employee({ firstName, lastName: "Demo" }),
    ),
  );
}

function fill(services: Services, transact: Transact, people: readonly Employee[]) {
  const demo = expensesDemo({
    records: services.records,
    companyCurrency: { read: () => Promise.resolve("GBP") },
    logger: createLogger("silent"),
  });
  return transact((tx) => demo.fill(SYSTEM, tx, people));
}

function asPerson(orm: Orm, employeeId: string) {
  return signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE"],
    definitions: registeredProfiles(),
  });
}

async function ownExpenses(services: Services, orm: Orm, employeeId: string) {
  const page = await services.expenses.listOwnExpenses(asPerson(orm, employeeId), {});
  return page.edges.map(({ node }) => node);
}
