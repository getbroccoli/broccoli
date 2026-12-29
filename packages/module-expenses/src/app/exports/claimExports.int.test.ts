import type { BankAccounts } from "@getbroccoli/sdk/bankAccounts";
import { type Orm, sql } from "@getbroccoli/sdk/db";
import type { Grant, SecurityContext } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  categoryId,
  decideAll,
  expect,
  expensesEmployee,
  expensesServices,
  financeEmployee,
  recordMeal,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

import { CLAIM } from "../claimRecordType";
import { PAYROLL_NUMBER } from "./personFields";

type Services = ReturnType<typeof expensesServices>;
type Person = { id: string; ctx: SecurityContext };

/** Weekday far enough ahead that no test run catches up with it. */
const PAYMENT_DAY = { paymentDate: "2099-12-21" };

test("only people who read everyone's claims get the formats", async ({ orm, seed }) => {
  const { services, finance, aisha, manager } = await payable(orm, seed);
  const sage = services.recordExports["expenses.sage_50"]!;

  expect(await sage.allowed!(finance.ctx)).toBe(true);
  expect(await sage.allowed!(manager.ctx)).toBe(false);
  expect(await sage.allowed!(aisha.ctx)).toBe(false);
});

test("writes a Sage 50 row with the codes saved for the person, category and rate", async ({
  orm,
  seed,
}) => {
  const { services, finance, aisha, manager } = await payable(orm, seed);
  await saveFields(orm, aisha, { "expenses.supplierCode": "BEGUA" });
  await saveLedgerCode(services, "Meals", "7406");
  await services.exportSettings.update(ADMIN, { sage50Standard20: "T1" });
  const claimId = await toPay(services, aisha, manager, "86.00");

  const { rows, problems } = await write(services, "expenses.sage_50", finance.ctx, [claimId]);

  expect(problems).toEqual([]);
  expect(rows).toMatchObject([{ Account: "BEGUA", "Nominal Code": "7406", "T/C": "T1" }]);
});

test("stops at a claim still waiting for approval", async ({ orm, seed }) => {
  const { services, finance, aisha } = await payable(orm, seed);
  const claimId = await claimed(services, aisha, "12.00");

  const { rows, problems } = await write(services, "expenses.sage_50", finance.ctx, [claimId]);

  expect(rows).toEqual([]);
  expect(problems).toMatchObject([{ recordIds: [claimId], blocks: true }]);
});

test("puts the payroll number in BrightPay's row for Finance", async ({ orm, seed }) => {
  const { services, finance, aisha, manager } = await payable(orm, seed);
  await saveFields(orm, aisha, { [PAYROLL_NUMBER]: "0042" });
  const claimId = await toPay(services, aisha, manager, "86.00");

  const { rows } = await write(services, "expenses.brightpay", finance.ctx, [claimId]);

  expect(rows).toMatchObject([
    {
      "Employee surname": "Begum",
      "Employee works number": "0042",
      "Addition 1 - Amount": "86.00",
    },
  ]);
});

test("hides payroll numbers from the person's manager", async ({ orm, seed }) => {
  const { services, aisha, manager } = await payable(orm, seed);
  await saveFields(orm, aisha, { [PAYROLL_NUMBER]: "0042", "expenses.supplierCode": "BEGUA" });

  const read = await services.records.readCustomFields(manager.ctx, "employee", [aisha.id]);

  expect(read.get(aisha.id)).toEqual({ "expenses.supplierCode": "BEGUA" });
});

test("writes full account numbers in the bank file and masks them in the rows", async ({
  orm,
  seed,
}) => {
  const { services, finance, aisha, manager } = await payable(orm, seed);
  await savePayFrom(services);
  const claimId = await toPay(services, aisha, manager, "86.00");

  const { rows, file } = await write(services, "expenses.metro", finance.ctx, [claimId]);

  expect(rows).toMatchObject([{ Account: "••••1234", Amount: "£86.00" }]);
  expect(file?.text).toMatch(/^201575,ACCOUNT HOLDER,31261234,86\.00,/);
});

test("stops at the caller's own claim when a colleague can pay it", async ({ orm, seed }) => {
  const { services, finance, manager } = await payable(orm, seed);
  await financeEmployee(orm, seed, { firstName: "Priya", lastName: "Shah" });
  await savePayFrom(services);
  await seed.manager(finance.id, manager.id);
  const claimId = await toPay(services, finance, manager, "86.00");

  const { rows, problems } = await write(services, "expenses.metro", finance.ctx, [claimId]);

  expect(rows).toEqual([]);
  expect(problems).toMatchObject([
    {
      message: expect.stringContaining("Priya Shah") as string,
      recordIds: [claimId],
      blocks: true,
    },
  ]);
});

test("stops at the caller's own claim even when they may not pay claims", async ({ orm, seed }) => {
  const { services, sam, manager } = await payable(orm, seed);
  await savePayFrom(services);
  const claimId = await toPay(services, sam, manager, "86.00");
  const reader = readerOf(orm, sam, [everyones(CLAIM), everyones("employee")]);

  const { rows, problems } = await write(services, "expenses.metro", reader, [claimId]);

  expect(rows).toEqual([]);
  expect(problems).toMatchObject([
    {
      message: expect.stringContaining("Lena Fischer") as string,
      recordIds: [claimId],
      blocks: true,
    },
  ]);
});

test("refuses claims of people the caller can't see", async ({ orm, seed }) => {
  const { services, aisha, sam, manager } = await payable(orm, seed);
  const claimId = await toPay(services, aisha, manager, "86.00");
  const reader = readerOf(orm, sam, [everyones(CLAIM)]);

  await expect(write(services, "expenses.sage_50", reader, [claimId])).rejects.toMatchObject({
    code: "CONFLICT",
    message: "You can’t see everyone these claims pay. Ask an admin for access to them on People.",
  });
});

test("stops a Bacs file without a service user number", async ({ orm, seed }) => {
  const { services, finance, aisha, manager } = await payable(orm, seed);
  await savePayFrom(services);
  const claimId = await toPay(services, aisha, manager, "86.00");

  const { problems } = await write(services, "expenses.bacs_standard_18", finance.ctx, [claimId]);

  expect(problems).toEqual([
    {
      message:
        "Add your Bacs Service User Number in Settings › Expenses › Exports. Without one, use your bank’s own format.",
      blocks: true,
    },
  ]);
});

test("gives other modules the lines of the claims the caller may read", async ({ orm, seed }) => {
  const { services, aisha, sam } = await payable(orm, seed);
  await saveLedgerCode(services, "Meals", "7406");
  const own = await claimed(services, aisha, "12.00");
  const sams = await claimed(services, sam, "15.00");

  expect(await services.claimLines.readClaimLines(aisha.ctx, [own, sams])).toMatchObject([
    { claimId: own, employeeId: aisha.id, approved: false, ledgerCode: "7406", amountMinor: 1200n },
  ]);
});

/** Aisha and Sam report to Rachel, and Lena in Finance pays them into the account 31261234. */
async function payable(orm: Orm, seed: TestSeed) {
  const manager = await expensesEmployee(orm, seed, { firstName: "Rachel", lastName: "Doyle" });
  const aisha = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const sam = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  await seed.manager(aisha.id, manager.id);
  await seed.manager(sam.id, manager.id);
  const services = expensesServices(orm, sameAccountForAll);
  await services.customFields.load();
  const finance = await financeEmployee(orm, seed);
  return { services, finance, aisha, sam, manager };
}

const sameAccountForAll: BankAccounts = {
  read: (_ctx, ids) =>
    Promise.resolve(
      new Map(
        ids.map((id) => [
          id,
          {
            accountName: "Account holder",
            sortCode: "201575",
            accountNumber: "31261234",
            rollNumber: null,
          },
        ]),
      ),
    ),
};

/** This person with only these permissions. */
function readerOf(orm: Orm, { id }: Person, grants: Grant[]): SecurityContext {
  return signedIn(orm, { employeeId: id, grants });
}

function everyones(object: Grant["object"]): Grant {
  return { key: `${object}.read.all`, object, actions: ["read"], scope: "all" };
}

function write(services: Services, format: string, ctx: SecurityContext, claimIds: string[]) {
  const registration = services.recordExports[format]!;
  return registration.write(ctx, claimIds, registration.inputs ? PAYMENT_DAY : {});
}

async function claimed(services: Services, person: Person, amount: string) {
  const expense = await recordMeal(services, person.ctx, { amount });
  const claim = await services.claims.claimExpenses(person.ctx, {
    expenseIds: [expense.id],
    title: "Client visit",
  });
  return claim.id;
}

async function toPay(services: Services, person: Person, manager: Person, amount: string) {
  const claimId = await claimed(services, person, amount);
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: decideAll(1, "approved"), comment: null },
  });
  return claimId;
}

function savePayFrom(services: Services) {
  return services.exportSettings.update(ADMIN, {
    payFromName: "Acme Corp",
    payFromSortCode: "201575",
    payFromAccountNumber: "11115678",
  });
}

function saveFields(orm: Orm, person: Person, fields: Record<string, string>) {
  return orm.execute(
    sql`update employees set fields = ${JSON.stringify(fields)}::jsonb where id = ${person.id}`,
  );
}

async function saveLedgerCode(services: Services, name: string, ledgerCode: string) {
  await services.categories.changeCategory(ADMIN, {
    id: await categoryId(services, name),
    name,
    ledgerCode,
    active: true,
    limitAmountMinor: null,
    limitBasis: null,
    limitAction: null,
  });
}
