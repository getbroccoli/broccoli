import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  attach,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  financeEmployee,
  recordMeal,
  test,
  type TestSeed,
} from "#test/support";

type Services = ReturnType<typeof expensesServices>;
type Orm = Parameters<typeof expensesServices>[0];
type Person = { id: string; ctx: SecurityContext };

test("finance sees that two people claimed the same receipt, on both claims", async ({
  orm,
  seed,
}) => {
  const { services, finance, aisha, sam } = await colleagues(orm, seed);
  const first = await claimReceipt(services, aisha, { title: "Team lunch" });
  const second = await claimReceipt(services, sam, { title: null });

  const found = await services.sameReceipts.readSameReceipts(finance.ctx, [
    first.expenseId,
    second.expenseId,
  ]);

  expect(found).toEqual(
    new Map([
      [first.expenseId, [{ claimId: second.claimId, text: "Same receipt as Sam Lee’s claim" }]],
      [
        second.expenseId,
        [{ claimId: first.claimId, text: "Same receipt as Aisha Begum’s claim “Team lunch”" }],
      ],
    ]),
  );
});

test("the claimants and a manager of one of them see nothing", async ({ orm, seed }) => {
  const { services, aisha, sam, manager } = await colleagues(orm, seed);
  const first = await claimReceipt(services, aisha);
  const second = await claimReceipt(services, sam);
  const ids = [first.expenseId, second.expenseId];

  for (const { ctx } of [aisha, sam, manager]) {
    expect(await services.sameReceipts.readSameReceipts(ctx, ids)).toEqual(new Map());
  }
});

test("a manager of both people sees it, also among the notes of the approval", async ({
  orm,
  seed,
}) => {
  const { services, aisha, sam, manager } = await colleagues(orm, seed);
  await seed.manager(sam.id, manager.id);
  const first = await claimReceipt(services, aisha);
  const second = await claimReceipt(services, sam);

  const notes = await services.checks.approvalNotes(manager.ctx, [
    first.expenseId,
    second.expenseId,
  ]);

  expect(notes.get(first.expenseId)).toContain("Same receipt as Sam Lee’s claim");
  expect(notes.get(second.expenseId)).toContain("Same receipt as Aisha Begum’s claim");
});

test("different files are not the same receipt", async ({ orm, seed }) => {
  const { services, finance, aisha, sam } = await colleagues(orm, seed);
  const first = await claimReceipt(services, aisha, { bytes: "Pret, till 1" });
  await claimReceipt(services, sam, { bytes: "Pret, till 2" });

  expect(await services.sameReceipts.readSameReceipts(finance.ctx, [first.expenseId])).toEqual(
    new Map(),
  );
});

test("one person's own claims with the same file are not reported here", async ({ orm, seed }) => {
  const { services, finance, aisha } = await colleagues(orm, seed);
  const first = await claimReceipt(services, aisha, { spendDate: "2026-12-10" });
  await claimReceipt(services, aisha, { spendDate: "2026-12-11" });

  expect(await services.sameReceipts.readSameReceipts(finance.ctx, [first.expenseId])).toEqual(
    new Map(),
  );
});

test("an expense its employee has not claimed is never hinted at", async ({ orm, seed }) => {
  const { services, finance, aisha, sam } = await colleagues(orm, seed);
  const claimed = await claimReceipt(services, aisha);
  const draft = await recordMeal(services, sam.ctx, { amount: "12.00" });
  await attach(services, services.transact, sam.ctx, draft.id);

  expect(await services.sameReceipts.readSameReceipts(finance.ctx, [claimed.expenseId])).toEqual(
    new Map(),
  );
});

test("withdrawing one of the claims takes the warning off the other", async ({ orm, seed }) => {
  const { services, finance, aisha, sam } = await colleagues(orm, seed);
  const first = await claimReceipt(services, aisha);
  const second = await claimReceipt(services, sam);

  await services.claims.withdrawClaim(sam.ctx, second.claimId);

  expect(await services.sameReceipts.readSameReceipts(finance.ctx, [first.expenseId])).toEqual(
    new Map(),
  );
});

/** Aisha with her manager Rachel, Sam with no manager, and Lena in Finance. */
async function colleagues(orm: Orm, seed: TestSeed) {
  const services = expensesServices(orm);
  const { employee: aisha, manager } = await expensesTeam(orm, seed);
  const sam = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Lee" });
  const finance = await financeEmployee(orm, seed);
  return { services, aisha, manager, sam, finance };
}

/** Claims a meal whose receipt holds these bytes. */
async function claimReceipt(
  services: Services,
  { ctx }: Person,
  {
    title = null,
    bytes = "the same receipt",
    spendDate,
  }: { title?: string | null; bytes?: string; spendDate?: string } = {},
) {
  const { id } = await recordMeal(services, ctx, {
    amount: "12.00",
    receipt: false,
    ...(spendDate && { spendDate }),
  });
  await attach(services, services.transact, ctx, id, bytes);
  const claim = await services.claims.claimExpenses(ctx, { expenseIds: [id], title });
  return { expenseId: id, claimId: claim.id };
}
