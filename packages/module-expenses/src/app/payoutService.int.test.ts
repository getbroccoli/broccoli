import type { BankAccounts } from "@getbroccoli/sdk/bankAccounts";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { expenseSentBackEmail } from "./expenseSentBack.email";
import {
  actingAs,
  ADMIN,
  decideAll,
  expect,
  expensesEmployee,
  expensesServices,
  financeEmployee,
  recordMeal,
  registeredProfiles,
  test,
  type TestSeed,
} from "#test/support";

const TODAY = parseCalendarDate("2026-12-18")!;

type Services = ReturnType<typeof expensesServices>;
type Person = { id: string; ctx: SecurityContext };
type Orm = Parameters<typeof expensesServices>[0];

test("a finance holder marks three claims paid by bank transfer and emails each employee", async ({
  orm,
  seed,
}) => {
  const { services, finance, aisha, sam, manager } = await payable(orm, seed);
  const first = await toPay(services, aisha, manager, "Leeds client visit", "186.40");
  const second = await toPay(services, aisha, manager, "Pret A Manger", "4.20");
  const third = await toPay(services, sam, manager, "Manchester trade show", "612.35");

  const paid = await services.payouts.markPaid(
    finance.ctx,
    {
      claimIds: [first.claimId, second.claimId, third.claimId],
      paidOn: "2026-12-16",
      method: "bank_transfer",
      reference: "ACME-EXP-16DEC",
    },
    TODAY,
  );

  expect(
    paid.every(
      ({ status, paymentReference }) => status === "paid" && paymentReference === "ACME-EXP-16DEC",
    ),
  ).toBe(true);
  expect(paid.filter(({ paidTo }) => paidTo === "20-15-75 ••••1234")).toHaveLength(2);
  expect(paid.filter(({ paidTo }) => paidTo === "40-47-84 ••••1122")).toHaveLength(1);
  expect(services.notices.map(({ recipientEmployeeId }) => recipientEmployeeId).sort()).toEqual(
    [aisha.id, sam.id].sort(),
  );
  expect(
    services.notices.every(({ emailTemplateKey }) => emailTemplateKey === "expenses.claim_paid"),
  ).toBe(true);
  const batch = services.notices[0]!.key.split(":")[1];
  expect(services.notices.every(({ key }) => key === `paid:${batch}:${key.split(":")[2]}`)).toBe(
    true,
  );
});

test("undo paid puts the claim back to to pay and emails the reason", async ({ orm, seed }) => {
  const { services, finance, aisha, manager } = await payable(orm, seed);
  const { claimId } = await toPay(services, aisha, manager, "Berlin partner visit", "86.00");
  await services.payouts.markPaid(
    finance.ctx,
    { claimIds: [claimId], paidOn: "2026-12-16", method: "bank_transfer", reference: null },
    TODAY,
  );

  const undone = await services.payouts.undoPaid(finance.ctx, {
    claimId,
    reason: "Transfer bounced, wrong account",
  });

  expect(undone).toMatchObject({
    status: "to_pay",
    paidOn: null,
    paidTo: null,
    paymentMethod: null,
  });
  const history = await services.claims.readHistory(finance.ctx, claimId, { first: 5 });
  expect(history.edges[0]?.node).toMatchObject({
    reason: "Transfer bounced, wrong account",
    cause: { kind: "expenses.payment_undone" },
  });
  expect(services.notices.at(-1)).toMatchObject({
    emailTemplateKey: "expenses.payment_undone",
    recipientEmployeeId: aisha.id,
  });
});

test("sending the only approved expense back closes the claim and emails the employee", async ({
  orm,
  seed,
}) => {
  const { services, finance, aisha, manager } = await payable(orm, seed);
  const { claimId, expenseId } = await toPay(services, aisha, manager, "Team lunch", "86.00");

  const sent = await services.payouts.sendBack(finance.ctx, {
    expenseIds: [expenseId],
    reason: "This was already paid on the card.",
  });

  expect(
    sent.map(({ status, claimId: left, decisionComment }) => [status, left, decisionComment]),
  ).toEqual([["rejected", null, "This was already paid on the card."]]);
  expect((await services.claims.readClaims(finance.ctx, [claimId])).get(claimId)).toMatchObject({
    status: "closed",
    total: { minor: 0n },
  });
  expect(services.notices).toMatchObject([
    { emailTemplateKey: "expenses.expense_sent_back", recipientEmployeeId: aisha.id },
  ]);
  expect((await expenseSentBackEmail(orm).readValues(aisha.ctx, expenseId))?.values).toMatchObject({
    reason: "This was already paid on the card.",
    expenses: [{ name: "Team lunch", total: "£86.00" }],
  });
});

test("an employee cannot mark their own claim paid", async ({ orm, seed }) => {
  const { services, aisha, manager } = await payable(orm, seed);
  const { claimId } = await toPay(services, aisha, manager, "Pret", "4.20");

  await expect(mark(services, aisha.ctx, [claimId])).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("a manager cannot mark a report's claim paid", async ({ orm, seed }) => {
  const { services, aisha, manager } = await payable(orm, seed);
  const { claimId } = await toPay(services, aisha, manager, "Pret", "4.20");

  await expect(mark(services, manager.ctx, [claimId])).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("an admin marks a claim paid through payroll with no paid-to account", async ({
  orm,
  seed,
}) => {
  const { services, aisha, manager } = await payable(orm, seed);
  const { claimId } = await toPay(services, aisha, manager, "Team lunch", "86.00");

  const [paid] = await services.payouts.markPaid(
    ADMIN,
    { claimIds: [claimId], paidOn: "2026-12-16", method: "payroll", reference: null },
    TODAY,
  );

  expect(paid).toMatchObject({ status: "paid", paymentMethod: "payroll", paidTo: null });
});

test("a bank transfer is refused when the employee has no bank details, and nothing is paid", async ({
  orm,
  seed,
}) => {
  const { services, finance, aisha, manager } = await payable(orm, seed, new Map());
  const { claimId } = await toPay(services, aisha, manager, "Team lunch", "86.00");

  await expect(mark(services, finance.ctx, [claimId])).rejects.toThrow(
    "Aisha Begum has no bank details.",
  );
  expect((await services.claims.readClaims(finance.ctx, [claimId])).get(claimId)?.status).toBe(
    "to_pay",
  );
});

test("a bank transfer by someone who may not see the bank details says so", async ({
  orm,
  seed,
}) => {
  const { finance, aisha, manager } = await payable(orm, seed);
  const services = expensesServices(orm, { read: () => Promise.resolve(new Map()) });
  const { claimId } = await toPay(services, aisha, manager, "Team lunch", "86.00");

  await expect(mark(services, finance.ctx, [claimId])).rejects.toThrow(
    "You can’t see Aisha Begum’s bank details, so you can’t mark this paid by bank transfer. Choose another method, or ask an admin for access.",
  );
});

test("one claim that is not to pay refuses the whole batch", async ({ orm, seed }) => {
  const { services, finance, aisha, manager } = await payable(orm, seed);
  const waiting = await toPay(services, aisha, manager, "Pret", "4.20");
  const expense = await recordMeal(services, aisha.ctx, { merchant: "Taxi", amount: "12.00" });
  const submitted = await services.claims.claimExpenses(aisha.ctx, {
    expenseIds: [expense.id],
    title: "Taxi",
  });

  await expect(mark(services, finance.ctx, [waiting.claimId, submitted.id])).rejects.toMatchObject({
    code: "CONFLICT",
  });
  expect(
    (await services.claims.readClaims(finance.ctx, [waiting.claimId])).get(waiting.claimId)?.status,
  ).toBe("to_pay");
});

test("a claim id that is not a uuid is missing", async ({ orm, seed }) => {
  const { services, finance } = await payable(orm, seed);

  await expect(mark(services, finance.ctx, ["not-a-uuid"])).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
});

test("a future paid-on date is refused", async ({ orm, seed }) => {
  const { services, finance, aisha, manager } = await payable(orm, seed);
  const { claimId } = await toPay(services, aisha, manager, "Pret", "4.20");

  await expect(mark(services, finance.ctx, [claimId], "2026-12-19")).rejects.toMatchObject({
    fieldErrors: [{ field: "paidOn", code: "future" }],
  });
});

test("a finance holder cannot mark their own claim paid when a colleague can", async ({
  orm,
  seed,
}) => {
  const { services, finance, manager } = await payable(orm, seed);
  await financeEmployee(orm, seed, { firstName: "Priya", lastName: "Shah" });
  const own = await ownClaimToPay(services, seed, finance, manager);

  await expect(markByPayroll(services, finance.ctx, [own.claimId])).rejects.toMatchObject({
    code: "CONFLICT",
    message: "“Client trip” is your own claim. Priya Shah can mark it paid.",
  });
});

test("a colleague marks a finance holder's claim paid", async ({ orm, seed }) => {
  const { services, finance, manager } = await payable(orm, seed);
  const priya = await financeEmployee(orm, seed, { firstName: "Priya", lastName: "Shah" });
  const own = await ownClaimToPay(services, seed, finance, manager);

  const [paid] = await markByPayroll(services, priya.ctx, [own.claimId]);

  expect(paid).toMatchObject({ id: own.claimId, status: "paid" });
});

test("the only person who pays claims marks their own paid", async ({ orm, seed }) => {
  const { services, finance, manager } = await payable(orm, seed);
  const own = await ownClaimToPay(services, seed, finance, manager);

  const [paid] = await markByPayroll(services, finance.ctx, [own.claimId]);

  expect(paid).toMatchObject({ id: own.claimId, status: "paid" });
});

test("a batch with the caller's own claim pays nothing", async ({ orm, seed }) => {
  const { services, finance, aisha, manager } = await payable(orm, seed);
  await financeEmployee(orm, seed, { firstName: "Priya", lastName: "Shah" });
  const other = await toPay(services, aisha, manager, "Leeds client visit", "186.40");
  const own = await ownClaimToPay(services, seed, finance, manager);

  await expect(
    markByPayroll(services, finance.ctx, [other.claimId, own.claimId]),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "“Client trip” is your own claim. Priya Shah can mark it paid.",
  });

  const claims = await services.claims.readClaims(ADMIN, [other.claimId, own.claimId]);
  expect([...claims.values()].map(({ status }) => status)).toEqual(["to_pay", "to_pay"]);
});

test("acting as the only other payer does not let someone pay their own claim", async ({
  orm,
  seed,
}) => {
  const { services, finance, manager } = await payable(orm, seed);
  const priya = await financeEmployee(orm, seed, { firstName: "Priya", lastName: "Shah" });
  await seed.manager(priya.id, finance.id);
  const own = await ownClaimToPay(services, seed, finance, manager);
  const asPriya = actingAs(orm, {
    actor: finance.ctx,
    employeeId: priya.id,
    profiles: ["EMPLOYEE", "expenses.FINANCE"],
    definitions: registeredProfiles(),
  });

  await expect(markByPayroll(services, asPriya, [own.claimId])).rejects.toMatchObject({
    code: "CONFLICT",
    message: "“Client trip” is your own claim. Priya Shah can mark it paid.",
  });
});

test("a refused own payment names the colleagues by name", async ({ orm, seed }) => {
  const { services, finance, manager } = await payable(orm, seed);
  await financeEmployee(orm, seed, { firstName: "Tom", lastName: "Reed" });
  await financeEmployee(orm, seed, { firstName: "Priya", lastName: "Shah" });
  const own = await ownClaimToPay(services, seed, finance, manager);

  await expect(markByPayroll(services, finance.ctx, [own.claimId])).rejects.toMatchObject({
    message: "“Client trip” is your own claim. Priya Shah or Tom Reed can mark it paid.",
  });
});

test("a finance holder reads which colleagues pay their claims", async ({ orm, seed }) => {
  const { services, finance, aisha } = await payable(orm, seed);
  const alone = await services.payouts.readColleaguesWhoPay(finance.ctx, [finance.id]);
  const priya = await financeEmployee(orm, seed, { firstName: "Priya", lastName: "Shah" });

  const joined = await services.payouts.readColleaguesWhoPay(finance.ctx, [finance.id, aisha.id]);
  const claimant = await services.payouts.readColleaguesWhoPay(aisha.ctx, [aisha.id]);

  expect(alone).toEqual(new Map());
  expect(joined).toEqual(new Map([[finance.id, [priya.id]]]));
  expect(claimant).toEqual(new Map());
});

/** Finance, Aisha, Sam and their manager, with the accounts Finance would read. */
async function payable(
  orm: Orm,
  seed: TestSeed,
  saved: Map<string, { sortCode: string; accountNumber: string }> | undefined = undefined,
) {
  const manager = await expensesEmployee(orm, seed, { firstName: "Rachel", lastName: "Doyle" });
  const aisha = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const sam = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  await seed.manager(aisha.id, manager.id);
  await seed.manager(sam.id, manager.id);
  const accounts =
    saved ??
    new Map([
      [aisha.id, { sortCode: "201575", accountNumber: "31261234" }],
      [sam.id, { sortCode: "404784", accountNumber: "70881122" }],
    ]);
  const services = expensesServices(orm, accountsOf(accounts));
  const finance = await financeEmployee(orm, seed);
  return { services, finance, aisha, sam, manager };
}

function accountsOf(saved: Map<string, { sortCode: string; accountNumber: string }>): BankAccounts {
  return {
    read: (_ctx, ids) =>
      Promise.resolve(
        new Map(
          ids.map((id) => {
            const digits = saved.get(id);
            return [
              id,
              digits ? { accountName: "Account holder", rollNumber: null, ...digits } : null,
            ];
          }),
        ),
      ),
  };
}

/** One approved expense, claimed and decided, so the claim is to pay. */
async function toPay(
  services: Services,
  employee: Person,
  manager: Person,
  title: string,
  amount: string,
) {
  const expense = await recordMeal(services, employee.ctx, { merchant: title, amount });
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expense.id],
    title,
  });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: decideAll(1, "approved"), comment: null },
  });
  return { claimId: claim.id, expenseId: expense.id };
}

/** The finance holder's own claim, approved by their manager. */
async function ownClaimToPay(services: Services, seed: TestSeed, finance: Person, manager: Person) {
  await seed.manager(finance.id, manager.id);
  return toPay(services, finance, manager, "Client trip", "86.00");
}

function markByPayroll(services: Services, ctx: SecurityContext, claimIds: string[]) {
  return services.payouts.markPaid(
    ctx,
    { claimIds, paidOn: "2026-12-16", method: "payroll", reference: null },
    TODAY,
  );
}

function mark(services: Services, ctx: SecurityContext, claimIds: string[], paidOn = "2026-12-16") {
  return services.payouts.markPaid(
    ctx,
    { claimIds, paidOn, method: "bank_transfer", reference: null },
    TODAY,
  );
}
