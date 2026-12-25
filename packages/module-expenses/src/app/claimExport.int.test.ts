import { sql } from "@getbroccoli/sdk/db";

import { CLAIM_RECORD_TYPE, expensesRecordTypes } from "../app";
import { claimDisplayTitle } from "../domain";
import {
  createRecordPortService,
  expect,
  expensesEmployee,
  expensesServices,
  financeEmployee,
  recordExportDependencies,
  recordMeal,
  test,
  withLabels,
} from "#test/support";

test("exports one row per filtered claim, with the employee's name", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const aisha = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const sam = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  await claim(services, aisha.ctx, "Leeds client visit");
  await claim(services, sam.ctx, "Sam's taxi");
  const port = exportPort(orm);

  const exported = await port.exportRecords(finance.ctx, CLAIM_RECORD_TYPE, {
    filter: [{ field: "employee", inJson: [aisha.id] }],
    fields: ["title", "employee", "status", "total"],
  });

  expect(exported).toMatchObject({ name: "claims.csv", rowCount: 1 });
  expect(exported.text).toBe(
    "\uFEFFClaim,Employee,Status,Total,Total currency\r\nLeeds client visit,Aisha Begum,Submitted,30.00,GBP\r\n",
  );
});

test("exports only the claims carrying the chosen label", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const kept = await claim(services, employee.ctx, "Client visit");
  await claim(services, employee.ctx, "Other");
  const labelId = await insertLabel(orm, "Client");
  await orm.execute(sql`
    insert into record_labels (record_type, record_id, label_id)
    values (${CLAIM_RECORD_TYPE}, ${kept.id}, ${labelId})
  `);

  const exported = await exportPort(orm).exportRecords(finance.ctx, CLAIM_RECORD_TYPE, {
    filter: [{ field: "labels", inJson: [labelId] }],
    fields: ["title"],
  });

  expect(exported.text).toBe("\uFEFFClaim\r\nClient visit\r\n");
});

test("an empty submitted day matches no claims", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  await claim(services, employee.ctx, "Lunch");

  const exported = await exportPort(orm).exportRecords(finance.ctx, CLAIM_RECORD_TYPE, {
    filter: [{ field: "submitted", isEmpty: true }],
    fields: ["title"],
  });

  expect(exported).toMatchObject({ rowCount: 0, text: "\uFEFFClaim\r\n" });
});

test("an empty paid date matches only unpaid claims", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const paid = await claim(services, employee.ctx, "Paid lunch");
  await claim(services, employee.ctx, "Unpaid lunch");
  await orm.execute(sql`
    update expense_claims
    set status = 'paid', paid_on = '2026-12-01', payment_method = 'payroll'
    where id = ${paid.id}
  `);

  const exported = await exportPort(orm).exportRecords(finance.ctx, CLAIM_RECORD_TYPE, {
    filter: [{ field: "paidOn", isEmpty: true }],
    fields: ["title"],
  });

  expect(exported.text).toBe("\uFEFFClaim\r\nUnpaid lunch\r\n");
});

test("exports the reference finance typed when it paid", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const { id } = await claim(services, employee.ctx, "Lunch");
  await orm.execute(sql`
    update expense_claims
    set status = 'paid', paid_on = '2026-12-01', payment_method = 'payroll',
      payment_reference = 'DEC-26'
    where id = ${id}
  `);

  const exported = await exportPort(orm).exportRecords(finance.ctx, CLAIM_RECORD_TYPE, {
    fields: ["title", "paymentReference"],
  });

  expect(exported.text).toBe("\uFEFFClaim,Payment reference\r\nLunch,DEC-26\r\n");
});

test("a submitted day keeps the claims from that London day", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const old = await claim(services, employee.ctx, "Old trip");
  await claim(services, employee.ctx, "Recent lunch");
  await orm.execute(sql`
    update expense_claims set submitted_at = '2020-06-15T12:00:00Z' where id = ${old.id}
  `);

  const exported = await exportPort(orm).exportRecords(finance.ctx, CLAIM_RECORD_TYPE, {
    filter: [{ field: "submitted", fromJson: "2020-06-15", toJson: "2020-06-15" }],
    fields: ["title"],
  });

  expect(exported.text).toBe("\uFEFFClaim\r\nOld trip\r\n");
});

test("the title shown for an untitled claim finds that claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const untitled = await claim(services, employee.ctx, null);
  await orm.execute(sql`
    update expense_claims set submitted_at = '2020-09-08T12:00:00Z' where id = ${untitled.id}
  `);
  const shown = claimDisplayTitle(null, new Date("2020-09-08T12:00:00Z"));

  const exported = await exportPort(orm).exportRecords(finance.ctx, CLAIM_RECORD_TYPE, {
    filter: [{ field: "title", contains: shown }],
    fields: ["title"],
  });

  expect(exported).toMatchObject({ rowCount: 1, text: `\uFEFFClaim\r\n${shown}\r\n` });
});

test("a search for the shown title finds an untitled claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const untitled = await claim(services, employee.ctx, null);
  await orm.execute(sql`
    update expense_claims set submitted_at = '2020-09-08T12:00:00Z' where id = ${untitled.id}
  `);
  const shown = claimDisplayTitle(null, new Date("2020-09-08T12:00:00Z"));

  const exported = await exportPort(orm).exportRecords(finance.ctx, CLAIM_RECORD_TYPE, {
    search: shown,
    fields: ["title"],
  });

  expect(exported).toMatchObject({ rowCount: 1, text: `\uFEFFClaim\r\n${shown}\r\n` });
});

test("an empty employee list matches no claims", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  await claim(services, employee.ctx, "Lunch");

  const exported = await exportPort(orm).exportRecords(finance.ctx, CLAIM_RECORD_TYPE, {
    filter: [{ field: "employee", inJson: [] }],
    fields: ["title"],
  });

  expect(exported.rowCount).toBe(0);
});

test("a colleague's export does not include someone else's claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const aisha = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const sam = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  await claim(services, aisha.ctx, "Aisha's lunch");
  await claim(services, sam.ctx, "Sam's taxi");

  const exported = await exportPort(orm).exportRecords(sam.ctx, CLAIM_RECORD_TYPE, {
    fields: ["title"],
  });

  expect(exported.text).toBe("\uFEFFClaim\r\nSam's taxi\r\n");
});

function exportPort(orm: Parameters<typeof expensesServices>[0]) {
  const recordTypes = withLabels(expensesRecordTypes(orm), orm);
  return createRecordPortService(recordTypes, recordExportDependencies(orm, recordTypes));
}

async function claim(
  services: ReturnType<typeof expensesServices>,
  ctx: Parameters<ReturnType<typeof expensesServices>["claims"]["claimExpenses"]>[0],
  title: string | null,
) {
  const expense = await recordMeal(services, ctx);
  return services.claims.claimExpenses(ctx, { expenseIds: [expense.id], title });
}

async function insertLabel(orm: Parameters<typeof expensesServices>[0], name: string) {
  const { rows } = await orm.execute<{ id: string }>(
    sql`insert into labels (name, colour) values (${`${name} ${crypto.randomUUID()}`}, 'grey') returning id`,
  );
  return rows[0]!.id;
}
