import { todayInLondon } from "@getbroccoli/sdk/dates";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  financeEmployee,
  recordMeal,
  recordPorts,
  test,
  titlesPageByPage,
  toPay,
} from "#test/support";

import { claimDisplayTitle } from "../domain";
import { CLAIM_RECORD_TYPE } from "./claimRecordType";

type Services = ReturnType<typeof expensesServices>;
type Ports = ReturnType<typeof recordPorts>;

test("lists an approved claim with who approved it", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const { claimId } = await toPay(services, employee, manager, "Leeds", "4.20");
  const ports = recordPorts(orm);

  const [listed] = await rows(ports, employee.ctx);
  const [read] = await ports.readRecordsByIds(employee.ctx, CLAIM_RECORD_TYPE, [claimId]);

  const expected = {
    title: "Leeds",
    employee: employee.id,
    approver: manager.id,
    submitted: todayInLondon(),
    status: "to_pay",
    paidOn: null,
    paymentMethod: null,
    paymentReference: null,
    total: { minor: "420", currency: "GBP" },
  };
  expect(listed?.values).toMatchObject(expected);
  expect(read?.values).toMatchObject(expected);
});

test("a claim nobody approved yet has no approver", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await claim(services, employee.ctx, "Leeds");

  expect(await rows(recordPorts(orm), employee.ctx)).toMatchObject([
    { values: { status: "submitted", approver: null } },
  ]);
});

test("an approver filter keeps the claims that person approved", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  await toPay(services, employee, manager, "Leeds", "4.20");
  await claim(services, employee.ctx, "York");

  const approved = await rows(recordPorts(orm), employee.ctx, {
    filter: [{ field: "approver", equalsJson: manager.id }],
  });

  expect(approved.map(({ title }) => title)).toEqual(["Leeds"]);
});

test("claims group by employee, status and payment method", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const finance = await financeEmployee(orm, seed);
  const today = todayInLondon();
  await toPay(services, employee, manager, "Leeds", "4.20");
  const paid = await toPay(services, manager, manager, "Hull", "8.00");
  await claim(services, employee.ctx, "York");
  await services.payouts.markPaid(
    finance.ctx,
    { claimIds: [paid.claimId], paidOn: today, method: "payroll", reference: null },
    today,
  );
  const ports = recordPorts(orm);

  expect(await groups(ports, finance.ctx, "employee")).toEqual({
    [employee.id]: 2,
    [manager.id]: 1,
  });
  expect(await groups(ports, finance.ctx, "status")).toEqual({ submitted: 1, to_pay: 1, paid: 1 });
  expect(await groups(ports, finance.ctx, "paymentMethod")).toEqual({ payroll: 1, none: 2 });
});

test("groups and the count leave out the claims a caller can't read", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  await claim(services, employee.ctx, "Leeds");
  await claim(services, colleague.ctx, "York");
  const ports = recordPorts(orm);

  const page = await ports.listRecords(employee.ctx, CLAIM_RECORD_TYPE, {});

  expect(await page.totalCount()).toBe(1);
  expect(await groups(ports, employee.ctx, "employee")).toEqual({ [employee.id]: 1 });
});

test("the claim sent last comes first, also among the claims of one day", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await claim(services, employee.ctx, "Hull");
  await claim(services, employee.ctx, "Leeds");
  await claim(services, employee.ctx, "Derby");

  expect(await titlesPageByPage(recordPorts(orm), employee.ctx, CLAIM_RECORD_TYPE)).toEqual([
    "Derby",
    "Leeds",
    "Hull",
  ]);
});

test.for(["title", "submitted", "status", "paidOn", "total"])(
  "pages by %s reach every claim once, the untitled and the unpaid one too",
  async (field, { orm, seed }) => {
    const services = expensesServices(orm);
    const { employee, manager } = await expensesTeam(orm, seed);
    await toPay(services, employee, manager, "Leeds", "4.20");
    await claim(services, employee.ctx, "York");
    await claim(services, employee.ctx, null);

    const seen = await titlesPageByPage(recordPorts(orm), employee.ctx, CLAIM_RECORD_TYPE, field);

    expect(seen.sort()).toEqual([claimDisplayTitle(null, new Date()), "Leeds", "York"]);
  },
);

type ListArgs = Parameters<Ports["listRecords"]>[2];

async function rows(ports: Ports, ctx: SecurityContext, args: ListArgs = {}) {
  const { edges } = await ports.listRecords(ctx, CLAIM_RECORD_TYPE, args);
  return edges.map(({ node }) => node);
}

/** How many claims each group holds, by its value; "none" for the group without one. */
async function groups(ports: Ports, ctx: SecurityContext, field: string) {
  const found = await ports.groupRecords(ctx, CLAIM_RECORD_TYPE, { field });
  return Object.fromEntries(found.map(({ value, count }) => [String(value ?? "none"), count]));
}

async function claim(services: Services, ctx: SecurityContext, title: string | null) {
  const { id } = await recordMeal(services, ctx);
  return services.claims.claimExpenses(ctx, { expenseIds: [id], title });
}
