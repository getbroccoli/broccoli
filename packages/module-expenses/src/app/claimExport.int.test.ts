import { sql } from "@getbroccoli/sdk/db";

import { CLAIM_RECORD_TYPE, expensesRecordTypes } from "../app";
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
  title: string,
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
