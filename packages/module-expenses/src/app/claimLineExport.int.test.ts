import { sql } from "@getbroccoli/sdk/db";
import { dateInLondon, parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  categoryId,
  decideAll,
  expect,
  expensesEmployee,
  expensesServices,
  financeEmployee,
  recordMeal,
  recordMileage,
  test,
} from "#test/support";

import { CLAIM_EXPORT_TOO_MANY_ROWS } from "../domain";

type Services = ReturnType<typeof expensesServices>;
type Person = { id: string; ctx: SecurityContext };

test("exports every line of the filtered claims with net, VAT, gross and the ledger code", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const aisha = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const sam = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  const meals = await categoryId(services, "Meals");
  // A ledger code is the point of this export. The category has no limit.
  await services.categories.changeCategory(ADMIN, {
    id: meals,
    name: "Meals",
    ledgerCode: "6400",
    active: true,
    limitAmountMinor: null,
    limitBasis: null,
    limitAction: null,
  });
  // This claim has no file. The export is not about the receipt rule.
  await allowClaimsWithoutAReceipt(services);
  const claim = await services.claims.claimExpenses(aisha.ctx, {
    expenseIds: [
      (
        await services.expenses.createExpense(aisha.ctx, {
          spendDate: "2026-12-10",
          merchant: "Pret",
          description: null,
          lines: [
            { categoryId: meals, description: "Lunch", amount: "12.00", vatRate: "standard_20" },
            { categoryId: meals, description: "Coffee", amount: "3.60", vatRate: "standard_20" },
          ],
        })
      ).id,
    ],
    title: "Leeds client visit",
  });
  await services.claims.claimExpenses(sam.ctx, {
    expenseIds: [(await recordMeal(services, sam.ctx, { merchant: "Taxi" })).id],
    title: "Sam's taxi",
  });

  const file = await services.lines.exportLines(finance.ctx, { employeeIds: [aisha.id] });

  const table = rows(file.text);
  expect(file).toMatchObject({ name: "claim-lines.csv", rowCount: 2 });
  expect(table[0]).toContain("Net");
  expect(table[0]).toContain("VAT");
  expect(table[0]).toContain("Gross");
  expect(table[0]).toContain("Ledger code");
  expect(table.map((row) => row[index(table, "Claim")])).toEqual([
    "Claim",
    "Leeds client visit",
    "Leeds client visit",
  ]);
  expect(table.map((row) => row[index(table, "Description")])).toEqual([
    "Description",
    "Lunch",
    "Coffee",
  ]);
  expect(table[1]).toEqual(
    expect.arrayContaining(["Meals", "6400", "10.00", "2.00", "12.00", "20"]),
  );
  expect(table[2]).toEqual(expect.arrayContaining(["Meals", "6400", "3.00", "0.60", "3.60", "20"]));
  expect(file.text).not.toContain("Sam's taxi");
  expect(table[1]![index(table, "Claim id")]).toBe(claim.id);
});

test("keeps a mileage line's miles and an empty ledger code, and a paid claim's date, method and reference", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const manager = await expensesEmployee(orm, seed, { firstName: "Rachel", lastName: "Doyle" });
  await seed.manager(employee.id, manager.id);
  const mileage = await recordMileage(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [mileage.id],
    title: "York",
  });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: decideAll(1, "approved"), comment: null },
  });
  const today = todayInLondon();
  await services.payouts.markPaid(
    finance.ctx,
    { claimIds: [claim.id], paidOn: today, method: "payroll", reference: "DEC-26" },
    parseCalendarDate(today)!,
  );

  const file = await services.lines.exportLines(finance.ctx, { employeeIds: [employee.id] });
  const line = rows(file.text)[1]!;
  const header = rows(file.text)[0]!;

  expect(line[header.indexOf("Category")]).toBe("Mileage");
  expect(line[header.indexOf("Ledger code")]).toBe("");
  expect(line[header.indexOf("Miles")]).toBe("10.0");
  expect(line[header.indexOf("VAT rate")]).toBe("");
  expect(line[header.indexOf("Original currency")]).toBe("");
  expect(line[header.indexOf("Paid date")]).toBe(today);
  expect(line[header.indexOf("Payment method")]).toBe("Payroll");
  expect(line[header.indexOf("Payment reference")]).toBe("DEC-26");
  expect(line[header.indexOf("Employee")]).toBe("Aisha Begum");
});

test("prints a foreign dinner's original amount, currency, rate and source", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  await orm.execute(
    sql`insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', '0.8624000000')`,
  );
  const meals = await categoryId(services, "Meals");
  // A foreign dinner has no file. The export is not about the receipt rule.
  await allowClaimsWithoutAReceipt(services);
  const expense = await services.expenses.createExpense(employee.ctx, {
    spendDate: "2026-12-08",
    merchant: "Dinner",
    description: null,
    foreign: { currency: "EUR", source: "ecb_daily" },
    lines: [{ categoryId: meals, description: null, original: "50.00", vatRate: "standard_20" }],
  });
  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expense.id],
    title: "Paris",
  });

  const file = await services.lines.exportLines(finance.ctx, { employeeIds: [employee.id] });
  const table = rows(file.text);
  const line = table[1]!;

  expect(line[index(table, "Net")]).toBe("35.93");
  expect(line[index(table, "VAT")]).toBe("7.19");
  expect(line[index(table, "Gross")]).toBe("43.12");
  expect(line[index(table, "Currency")]).toBe("GBP");
  expect(line[index(table, "Original amount")]).toBe("50.00");
  expect(line[index(table, "Original currency")]).toBe("EUR");
  expect(line[index(table, "Rate")]).toBe("0.8624000000");
  expect(line[index(table, "Rate source")]).toBe("ECB daily");
});

test("a London submitted day keeps the claims from that day", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const kept = await claimed(services, employee, "Kept");
  await claimed(services, employee, "Also that day");
  const day = dateInLondon(kept.submittedAt);

  const byDay = await services.lines.exportLines(finance.ctx, {
    submittedFrom: day,
    submittedTo: day,
  });

  expect(byDay.text).toContain("Kept");
  expect(byDay.text).toContain("Also that day");
});

test("a different submitted day matches no lines", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  await claimed(services, employee, "Kept");

  const otherDay = await services.lines.exportLines(finance.ctx, { submittedTo: "2020-01-01" });

  expect(otherDay).toMatchObject({ rowCount: 0 });
  expect(otherDay.text.startsWith("\uFEFFClaim id,")).toBe(true);
});

test("a label keeps only the claims that carry it", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const kept = await claimed(services, employee, "Kept");
  await claimed(services, employee, "Dropped");
  const labelId = await insertLabel(orm, "Client");
  await orm.execute(sql`
    insert into record_labels (record_type, record_id, label_id)
    values ('expenses.Claim', ${kept.id}, ${labelId})
  `);

  const byLabel = await services.lines.exportLines(finance.ctx, { labelIds: [labelId] });

  expect(byLabel.text).toContain("Kept");
  expect(byLabel.text).not.toContain("Dropped");
});

test("no claim is both labelled and unlabelled", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  await claimed(services, await expensesEmployee(orm, seed), "Lunch");

  const both = await services.lines.exportLines(finance.ctx, { labelled: true, unlabelled: true });

  expect(both).toMatchObject({ rowCount: 0 });
});

test("refuses a caller who cannot read every claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await team(orm, seed);
  const { id: expenseId } = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [expenseId], title: "Lunch" });

  await expect(services.lines.exportLines(employee.ctx, {})).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(services.lines.exportLines(manager.ctx, {})).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("refuses an export over 10,000 lines", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const { id: expenseId } = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [expenseId], title: "Lunch" });
  await orm.execute(sql`
    insert into expense_lines (expense_id, position, category_id, amount_minor, vat_rate, vat_minor)
    select ${expenseId}, n, category_id, 1200, 'standard_20', 200
    from expense_lines, generate_series(2, 10001) as n
    where expense_id = ${expenseId}
  `);

  await expect(services.lines.exportLines(finance.ctx, {})).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: CLAIM_EXPORT_TOO_MANY_ROWS,
  });
});

test("exports a per diem line with the Per diem category", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const expense = await services.expenses.createPerDiem(employee.ctx, {
    description: "Client visit",
    leaveAt: "2026-12-08T07:30",
    returnAt: "2026-12-08T21:15",
    placeId: null,
    meals: [],
  });
  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expense.id],
    title: "Client visit",
  });

  const file = await services.lines.exportLines(finance.ctx, { employeeIds: [employee.id] });

  const table = rows(file.text);
  expect(file.rowCount).toBe(1);
  expect(table[1]![index(table, "Category")]).toBe("Per diem");
});

/** These claims have no receipt. The default £0 rule would refuse them. */
async function allowClaimsWithoutAReceipt(services: Services) {
  await services.settings.update(ADMIN, {
    vatRegistered: true,
    receiptRequiredAbove: "100000.00",
    maxSpendAgeDays: 90,
  });
}

async function claimed(services: Services, person: Person, title: string) {
  const expense = await recordMeal(services, person.ctx, { merchant: title });
  return services.claims.claimExpenses(person.ctx, { expenseIds: [expense.id], title });
}

async function team(
  orm: Parameters<typeof expensesServices>[0],
  seed: Parameters<typeof expensesEmployee>[1],
) {
  const employee = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const manager = await expensesEmployee(orm, seed, { firstName: "Rachel", lastName: "Doyle" });
  await seed.manager(employee.id, manager.id);
  return { employee, manager };
}

async function insertLabel(orm: Parameters<typeof expensesServices>[0], name: string) {
  const { rows } = await orm.execute<{ id: string }>(
    sql`insert into labels (name, colour) values (${`${name} ${crypto.randomUUID()}`}, 'grey') returning id`,
  );
  return rows[0]!.id;
}

function rows(text: string): string[][] {
  return text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n$/, "")
    .split("\r\n")
    .map((line) => line.split(","));
}

function index(table: string[][], header: string): number {
  return table[0]!.indexOf(header);
}
